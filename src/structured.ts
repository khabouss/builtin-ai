import { Ajv } from 'ajv'
import type { GbnfJsonSchema, GbnfJsonSchemaToType } from 'node-llama-cpp'
export type Schema = GbnfJsonSchema
export type SchemaResult<S extends Schema> = GbnfJsonSchemaToType<S>
const ajv = new Ajv({strict:false,allErrors:true,validateFormats:false})
export function validateSchema(schema:Schema) {return ajv.compile(schema)}
export function parseStructured<S extends Schema>(text:string,schema:S):SchemaResult<S>{
  let result:unknown
  try{result=JSON.parse(text)}catch{throw new Error('Model did not return valid JSON (possibly truncated)')}
  const validate=validateSchema(schema)
  if(!validate(result))throw new Error('Model output failed schema validation: '+ajv.errorsText(validate.errors))
  return result as SchemaResult<S>
}
export interface Tool<S extends Schema=Schema> {
  name:string; description:string; schema:S; grammar?:string; execute:(input:SchemaResult<S>)=>unknown|Promise<unknown>
}
