import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dir=resolve(process.env.ECHO_DATA_DIR||'data');
mkdirSync(dir,{recursive:true,mode:0o700});
const keyPath=resolve(dir,'evidence.key');
if(!existsSync(keyPath))writeFileSync(keyPath,randomBytes(32),{mode:0o600,flag:'wx'});
const key=readFileSync(keyPath);

export const id = prefix => prefix+'-'+randomUUID().slice(0,12);
export const now = () => new Date().toISOString();
export const digest = value => createHash('sha256').update(value).digest('hex');
export function requireThat(condition,message,status=400) {
  if (!condition) throw Object.assign(new Error(message),{status});
}
export function seal(value) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,nonce);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64');
}
export function unseal(value) {
  const bytes = Buffer.from(value,'base64');
  const decipher = createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());
}
export function passwordHash(password,salt=randomBytes(16).toString('hex')) {
  return salt+'.'+scryptSync(password,salt,64).toString('hex');
}
export function authentic(password,stored) {
  if(!stored)return false;
  const actual=Buffer.from(passwordHash(password,stored.split('.')[0]));
  const expected=Buffer.from(stored);
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
