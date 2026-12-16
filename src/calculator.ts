/** Exact, bounded rational arithmetic. No eval, I/O, model, or dynamic code. */
export interface CalculationResult {
  /** Canonical integer, or reduced fraction with positive denominator. */
  exact: string
  numerator: string
  denominator: string
}
export const calculatorLimits = Object.freeze({maxCharacters:1024,maxTokens:256,maxDepth:32,maxLiteralDigits:128,maxResultDigits:512})
export class CalculationError extends Error {
  readonly code = 'BUILTIN_AI_CALCULATION_ERROR'
  constructor(message:string){super(message);this.name='CalculationError'}
}
type Rational = {n:bigint; d:bigint}
const fail=(message:string):never=>{throw new CalculationError(message)}
const abs=(n:bigint)=>n<0n?-n:n
function gcd(a:bigint,b:bigint){a=abs(a);b=abs(b);while(b!==0n){const r=a%b;a=b;b=r}return a}
function rational(n:bigint,d=1n):Rational {
  if(d===0n)fail('Division by zero')
  if(d<0n){n=-n;d=-d}
  const g=gcd(n,d)
  n/=g;d/=g
  if(abs(n).toString().length>calculatorLimits.maxResultDigits||d.toString().length>calculatorLimits.maxResultDigits)fail('Calculation exceeds intermediate result limit')
  return {n,d}
}
function operation(a:Rational,b:Rational,op:string):Rational {
  switch(op){
    case '+':return rational(a.n*b.d+b.n*a.d,a.d*b.d)
    case '-':return rational(a.n*b.d-b.n*a.d,a.d*b.d)
    case '*':return rational(a.n*b.n,a.d*b.d)
    case '/':return rational(a.n*b.d,a.d*b.n)
    default:return fail('Unknown operator')
  }
}
type Token={kind:'number';text:string}|{kind:'+'|'-'|'*'|'/'|'('|')';text:string}
function tokenize(expression:string):Token[]{
  const tokens:Token[]=[]
  let i=0
  while(i<expression.length){
    const c=expression[i]!
    if(/[ \t\r\n]/.test(c)){i++;continue}
    if('+-*/()'.includes(c)){
      tokens.push({kind:c as Exclude<Token['kind'],'number'>,text:c});i++
    }else if(/[0-9.]/.test(c)){
      const start=i
      while(i<expression.length&&/[0-9.]/.test(expression[i]!))i++
      const text=expression.slice(start,i)
      if(!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(text))fail('Invalid decimal literal')
      if(text.replace('.','').length>calculatorLimits.maxLiteralDigits)fail('Numeric literal exceeds digit limit')
      tokens.push({kind:'number',text})
    }else fail('Unsupported expression character')
    if(tokens.length>calculatorLimits.maxTokens)fail('Expression exceeds token limit')
  }
  return tokens
}
function literal(text:string):Rational{
  const [whole,fraction='']=text.split('.')
  return rational(BigInt((whole||'0')+fraction),10n**BigInt(fraction.length))
}
/**
 * Parse a restricted arithmetic expression: decimal literals, parentheses,
 * unary +/- and binary + - * /. Multiplication/division precede addition/
 * subtraction; binary operators associate left. Fractions are exact BigInt.
 */
export function calculate(expression:string):CalculationResult {
  if(typeof expression!=='string'||expression.length===0)fail('Expression must be a non-empty string')
  if(expression.length>calculatorLimits.maxCharacters)fail('Expression exceeds character limit')
  const tokens=tokenize(expression)
  let at=0
  const peek=()=>tokens[at]?.kind
  function atom(depth:number):Rational {
    if(depth>calculatorLimits.maxDepth)fail('Expression exceeds nesting limit')
    const next=tokens[at++]
    if(!next)return fail('Expected a number or parenthesis')
    if(next.kind==='number')return literal(next.text)
    if(next.kind==='+'||next.kind==='-'){
      const value=atom(depth+1)
      return next.kind==='-'?{n:-value.n,d:value.d}:value
    }
    if(next.kind==='('){
      const value=sum(depth+1)
      if(peek()!==')')fail('Expected closing parenthesis')
      at++
      return value
    }
    return fail('Expected a number or parenthesis')
  }
  function product(depth:number):Rational {
    let value=atom(depth)
    while(peek()==='*'||peek()==='/'){const op=tokens[at++]!.kind;value=operation(value,atom(depth),op)}
    return value
  }
  function sum(depth:number):Rational {
    let value=product(depth)
    while(peek()==='+'||peek()==='-'){const op=tokens[at++]!.kind;value=operation(value,product(depth),op)}
    return value
  }
  const result=sum(0)
  if(at!==tokens.length)fail('Unexpected trailing token')
  const numerator=result.n.toString(),denominator=result.d.toString()
  return {exact:result.d===1n?numerator:numerator+'/'+denominator,numerator,denominator}
}
// Constrain native output to a JSON object containing a single arithmetic
// expression. The bounded parser remains authoritative, including depth,
// token count, decimal digits and division by zero.
const calculatorGrammar = String.raw`root ::= "{" ws "\"expression\"" ws ":" ws "\"" ws sum ws "\"" ws "}"
sum ::= product (ws [+-] ws product)*
product ::= atom (ws [*/] ws atom)*
atom ::= ([+-] ws)* (decimal | "(" ws sum ws ")")
decimal ::= [0-9]+ ("." [0-9]+)? | "." [0-9]+
ws ::= " "*`

/** An explicit, caller-selected tool for BuiltinAI.call; no automatic execution.
 * Opt into native expression-constrained decoding; existing default is unchanged.
 */
export function createCalculatorTool(options: {constrained?:boolean} = {}){
  if(options.constrained!==undefined&&typeof options.constrained!=='boolean')throw new TypeError('constrained must be boolean')
  return {
    name:'calculator',
    description:'Translate the requested arithmetic into an expression using only decimal numbers, +, -, *, / and parentheses. Do not compute the answer yourself.',
    schema:{type:'object',properties:{expression:{type:'string'}},required:['expression'],additionalProperties:false} as const,
    ...(options.constrained ? {grammar:calculatorGrammar} : {}),
    execute:({expression}:{expression:string})=>calculate(expression)
  }
}
