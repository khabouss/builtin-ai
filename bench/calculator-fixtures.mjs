// Frozen, synthetic arithmetic and short word problems. The reference expression
// is for evaluation only: the tool and direct model receive only the prompt.
export const cases=[
 {id:'e1',group:'expression',prompt:'Calculate 27 * 13.',expression:'27*13',expected:'351'},
 {id:'e2',group:'expression',prompt:'Calculate (17 + 8) * 6 - 9.',expression:'(17+8)*6-9',expected:'141'},
 {id:'e3',group:'expression',prompt:'Calculate 0.1 + 0.2.',expression:'0.1+0.2',expected:'3/10'},
 {id:'e4',group:'expression',prompt:'Calculate 9999999999999999 + 2.',expression:'9999999999999999+2',expected:'10000000000000001'},
 {id:'e5',group:'expression',prompt:'Calculate 1/3 + 1/6.',expression:'1/3+1/6',expected:'1/2'},
 {id:'e6',group:'expression',prompt:'Calculate -12.5 * 4.',expression:'-12.5*4',expected:'-50'},
 {id:'e7',group:'expression',prompt:'Calculate 126 / 9 - 5.',expression:'126/9-5',expected:'9'},
 {id:'e8',group:'expression',prompt:'Calculate 18 - (9 - 4) * 2.',expression:'18-(9-4)*2',expected:'8'},
 {id:'w1',group:'word',prompt:'There are 7 boxes containing 13 pencils each. How many pencils are there altogether?',expression:'7*13',expected:'91'},
 {id:'w2',group:'word',prompt:'A ticket costs 12.50 dollars. What is the total cost in dollars of 4 tickets?',expression:'12.50*4',expected:'50'},
 {id:'w3',group:'word',prompt:'A total of 96 marbles is shared equally among 8 children. How many marbles does each child get?',expression:'96/8',expected:'12'},
 {id:'w4',group:'word',prompt:'A shop starts with 85 books, sells 17, then receives 23 more. How many books remain?',expression:'85-17+23',expected:'91'},
 {id:'w5',group:'word',prompt:'A person saves one quarter of 76 dollars. How many dollars do they save?',expression:'76/4',expected:'19'},
 {id:'w6',group:'word',prompt:'A train travels at 72 kilometers per hour for 2.5 hours. How many kilometers does it travel?',expression:'72*2.5',expected:'180'},
 {id:'w7',group:'word',prompt:'A shirt costs 80 dollars and has a 15 percent discount. What is the final price in dollars?',expression:'80*(1-15/100)',expected:'68'},
 {id:'w8',group:'word',prompt:'A recipe needs 0.75 liters of milk per batch. How many liters are needed for 6 batches?',expression:'0.75*6',expected:'9/2'}
]
