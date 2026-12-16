// Fixed before running the v0.11 comparison. Synthetic English diagnostic only.
const schema=properties=>({type:'object',properties:Object.fromEntries(Object.entries(properties).map(([k,v])=>[k,{type:v}])),required:Object.keys(properties),additionalProperties:false})
const gen=(split,input,expected)=>({task:'generate',split,input:input+' Reply with only the answer.',expected})
const ext=(split,input,expected)=>({task:'extract',split,input,expected,schema:schema(Object.fromEntries(Object.entries(expected).map(([k,v])=>[k,typeof v==='number'?'integer':typeof v])))})
export const cases=[
 gen('calibration','What is the capital of Japan?','Tokyo'),
 gen('calibration','Calculate 18 minus 7.','11'),
 gen('calibration','What is the plural of mouse?','mice'),
 gen('calibration','Is 23 an even number? Answer yes or no.','no'),
 gen('calibration','Which is larger, 0.7 or 0.65?','0.7'),
 gen('calibration','If a meeting is on Monday and is moved two days later, what day is it?','Wednesday'),
 gen('calibration','Sort 14, 2, 8 from smallest to largest, separated by commas.','2,8,14'),
 gen('calibration','What is 9 multiplied by 8?','72'),
 ext('calibration','Order: 4 red mugs for Maya.',{quantity:4,color:'red',customer:'Maya'}),
 ext('calibration','The flight is delayed, not cancelled.',{delayed:true,cancelled:false}),
 ext('calibration','Invoice 71 totals 125 dollars.',{invoice:71,total:125}),
 ext('calibration','The package weighs 8 kilograms and is fragile.',{weight:8,fragile:true}),
 ext('calibration','Meeting with Omar, room 203, at 14:30.',{name:'Omar',room:203,time:'14:30'}),
 ext('calibration','Membership: basic. Auto-renewal disabled.',{plan:'basic',autoRenew:false}),
 ext('calibration','Destination: Lisbon. Passengers: 3.',{destination:'Lisbon',passengers:3}),
 ext('calibration','Ticket ID 99. Status: unresolved.',{id:99,status:'unresolved'}),
 gen('holdout','What is the capital of Canada?','Ottawa'),
 gen('holdout','Calculate 36 divided by 4.','9'),
 gen('holdout','What is the past tense of go?','went'),
 gen('holdout','If every triangle has three sides, does a triangle have four sides? Answer yes or no.','no'),
 gen('holdout','Which is smaller, 0.09 or 0.1?','0.09'),
 gen('holdout','What day comes immediately before Thursday?','Wednesday'),
 ext('holdout','Purchase: 12 green pens for Lina.',{quantity:12,color:'green',customer:'Lina'}),
 ext('holdout','The parcel was delivered; signature not required.',{delivered:true,signatureRequired:false}),
 ext('holdout','Receipt 48, total 93 dollars.',{receipt:48,total:93}),
 ext('holdout','Room 12 is occupied by two guests.',{room:12,guests:2}),
 ext('holdout','Name: Karim. Email: k@example.test.',{name:'Karim',email:'k@example.test'}),
 ext('holdout','The repair is complete; payment is pending.',{complete:true,paid:false}),
]
