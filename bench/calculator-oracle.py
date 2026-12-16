"""Create deterministic differential fixtures using Python's Fraction oracle."""
from fractions import Fraction
from pathlib import Path
import json
import random

rng = random.Random(20261212)
def leaf():
    n = rng.randint(0, 10000)
    places = rng.randrange(4)
    text = str(n) if not places else f"{n // 10**places}.{n % 10**places:0{places}d}"
    sign = rng.choice(["", "", "+", "-"])
    return sign+text, Fraction(-n if sign == "-" else n, 10**places)

def tree(depth):
    if not depth or rng.random() < .3:
        return leaf()
    a, x = tree(depth-1)
    b, y = tree(depth-1)
    op = rng.choice(["+", "-", "*", "/"])
    if op == "/" and y == 0:
        op = "+"
    if op == "+": z = x+y
    elif op == "-": z = x-y
    elif op == "*": z = x*y
    else: z = x/y
    return f"({a} {op} {b})", z

rows = []
for i in range(300):
    expression, value = tree(rng.randint(1, 5))
    rows.append({"expression": expression, "exact": str(value)})
p = Path(__file__).resolve().parent.parent / "test" / "fixtures" / "calculator-oracle.json"
p.write_text(json.dumps(rows, indent=2)+"\n")
print(f"Generated {len(rows)} independently computed Fraction fixtures")
