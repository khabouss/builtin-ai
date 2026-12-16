"""Independent Python validation of saved scores and public-source references.
Never eval model text. Arithmetic is interpreted from a restricted AST.
Run after prepare-gsm8k-calculator and the benchmark.
"""
import ast
import hashlib
import json
import operator
import re
import sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

root = Path(__file__).resolve().parents[1]
report_dir = Path(sys.argv[1]) if len(sys.argv)>1 else root/'bench/gsm8k-constrained-v18'
source_path = Path(sys.argv[2]) if len(sys.argv)>2 else root/'.integration-cache/gsm8k-source.jsonl'
sha = lambda x: hashlib.sha256(x).hexdigest()
raw = source_path.read_bytes()
assert sha(raw) == '3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14'
source = [json.loads(line) for line in raw.splitlines()]
assert len(source) == 1319
prior = sorted(range(len(source)), key=lambda i: sha(f'builtin-ai-gsm8k-v1:{i}'.encode()))[:20]
prior_calculator = sorted(set(range(len(source)))-set(prior), key=lambda i: sha(f'builtin-ai-gsm8k-calculator-v1:{i}'.encode()))[:20]
sample = sorted(sorted(set(range(len(source)))-set(prior)-set(prior_calculator), key=lambda i: sha(f'builtin-ai-gsm8k-constrained-v1:{i}'.encode()))[:20])
report = json.loads((report_dir/'report.json').read_text())
assert [row['index'] for row in report['manifest']['rows']] == sample

def numeric(value):
    if not isinstance(value, str) or len(value)>1024:
        return None
    value = value.strip()
    frac = re.fullmatch(r'([+-]?[0-9]+)\s*/\s*([+-]?[0-9]+)', value)
    if frac:
        return str(Fraction(int(frac[1]), int(frac[2]))) if int(frac[2]) else None
    if re.fullmatch(r'[+-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?', value):
        return str(Fraction(value.replace(',', '')))
    return None

def arithmetic(expr):
    assert len(expr)<=1024 and re.fullmatch(r'[0-9.+*/() \t\r\n-]+', expr)
    # Python rejects leading-zero integer literals; normalize each numeric
    # token independently, preserving exact decimal values.
    expr = re.sub(r'(?<![0-9.])(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)', lambda m: ('0' if m[0].startswith('.') else '') + re.sub(r'^0+(?=[0-9])','',m[0]), expr.strip())
    ops = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}
    def visit(node):
        if isinstance(node, ast.Constant) and type(node.value) in (int,float):
            return Fraction(ast.get_source_segment(expr,node))
        if isinstance(node, ast.UnaryOp) and type(node.op) in (ast.UAdd,ast.USub):
            return visit(node.operand)*(-1 if isinstance(node.op,ast.USub) else 1)
        if isinstance(node,ast.BinOp) and type(node.op) in ops:
            return ops[type(node.op)](visit(node.left),visit(node.right))
        raise ValueError('Unsupported AST')
    return str(visit(ast.parse(expr,mode='eval').body))

expected = {}
for row in report['manifest']['rows']:
    item = source[row['index']]
    answer = numeric(item['answer'].strip().split('\n')[-1].removeprefix('#### '))
    assert answer == row['expected']
    assert sha(item['question'].encode()) == row['promptHash']
    assert sha(json.dumps([item['question'],item['answer']],ensure_ascii=False,separators=(',',':')).encode()) == row['rowHash']
    expected[row['index']] = answer

pairs = {}
n = 0
tool_success = 0
for run in report['results']:
    records=run['records']
    assert [r['index'] for r in records]==sample
    values=[]
    for row in records:
        assert row['expected']==expected[row['index']]
        value=None
        if row['error'] is None:
            if run['mode']=='direct':
                value=numeric(row['response'])
            else:
                value=arithmetic(row['expression'])
                assert value == row['result']['exact']
                tool_success+=1
        assert value==row['normalized']
        correct=value is not None and value==expected[row['index']]
        assert correct==row['pass']
        values.append(correct)
        n+=1
    assert sum(values)==run['summary']['correct']
    pairs.setdefault(run['profile'],{})[run['mode']]=values
for profile,modes in pairs.items():
    counter=Counter(zip(modes['legacy'],modes['constrained']))
    assert report['paired'][profile]==dict(bothCorrect=counter[True,True],legacyOnly=counter[True,False],constrainedOnly=counter[False,True],neither=counter[False,False])
assert n==80
print(f'Independent Python validation: {n} scores, {len(expected)} source references, {tool_success} accepted tool expressions, both paired tables match.')
