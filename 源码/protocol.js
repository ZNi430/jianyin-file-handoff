'use strict'

const MiB = 1048576
const MAX = 32 * MiB
const MAX_PACKET = MAX + 960
const ENC = 'RSA-OAEP', SIG = 'RSA-PSS', HASH = 'SHA-256'
const pss = {name: SIG, saltLength: 32}
const web = globalThis.crypto?.subtle
const utf = s => new TextEncoder().encode(s)
const decode = b => new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(b)
const rand = n => crypto.getRandomValues(new Uint8Array(n))
const hex = b => Array.from(b, n => n.toString(16).padStart(2,'0')).join('')
const unhex = s => Uint8Array.from(s.match(/../g), v => parseInt(v,16))
const base64 = b => btoa(String.fromCharCode(...b))
const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const same = (a,b) => a.length === b.length && a.every((n,i) => b[i] === n)
const digest = async b => new Uint8Array(await web.digest(HASH,b))
const join = (...parts) => {
    const bytes = new Uint8Array(parts.reduce((n,p) => n+p.length,0))
    let pos = 0
    for (const p of parts) { bytes.set(p,pos); pos += p.length }
    return bytes
}
class Rejected extends Error {
    constructor(code,message) { super(message); this.code = code }
}
function requireValid(test,code,reason) {
    if (!test) throw new Rejected(code,reason)
}
const coreID = '__CORE_ID__'
let wasm
async function startCore() {
    if (!web || !globalThis.WebAssembly) throw Error('请用新版 Edge 或 Chrome 直接打开本地 HTML 文件。')
    const bytes = from64('__WASM__')
    if (hex(await digest(bytes)) !== coreID) throw Error('SM4 模块校验失败，请重新构建。')
    wasm = (await WebAssembly.instantiate(bytes)).instance.exports
    if (!vector()) throw Error('SM4 标准向量验证未通过。')
}
function vector() {
    const plain = unhex('0123456789abcdeffedcba9876543210')
    const cipher = unhex('681edf34d206965e86b3e94f536e4246')
    const mem = new Uint8Array(wasm.memory.buffer,wasm.workspace(),48)
    try {
        mem.set(plain); mem.set(plain,16)
        wasm.block_test(0)
        if (!same(mem.subarray(32),cipher)) return false
        mem.set(cipher,16)
        wasm.block_test(1)
        return same(mem.subarray(32),plain)
    } finally { mem.fill(0) }
}
function sm4(key,nonce,data) {
    if (key.length !== 16 || nonce.length !== 12 || data.length > MAX+320) throw Error('SM4 输入长度不符。')
    const mem = new Uint8Array(wasm.memory.buffer,wasm.workspace(),32+MiB)
    const result = new Uint8Array(data.length)
    try {
        mem.set(key); mem.set(nonce,16)
        for (let i=0; i<data.length; i+=MiB) {
            const piece = data.subarray(i,i+MiB)
            mem.set(piece,32)
            if (wasm.ctr(i/16,piece.length) !== 1) throw Error('计数器越界。')
            result.set(mem.subarray(32,32+piece.length),i)
        }
        return result
    } finally { mem.fill(0,0,32+Math.min(MiB,data.length)) }
}

const rsaParams = name => ({name,modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:HASH})
const encodeKey = async (format,key) => base64(new Uint8Array(await web.exportKey(format,key)))
const decodeKey = (format,b64,name,usage) => web.importKey(format,from64(b64),rsaParams(name),format==='spki',[usage])
const clean = s => typeof s === 'string' && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(s)
function checkName(name) {
    requireValid(clean(name) && name.trim() === name && name.length > 0 && name.length <= 24 &&
        name === decode(utf(name)),'name','请填写 1 至 24 个字符的身份名称。')
}
function checkFile(name,size) {
    requireValid(clean(name) && name.length > 0 && utf(name).length <= 255 &&
        decode(utf(name)) === name && !/[\\/:*?"<>|]/.test(name) && !/[. ]$/.test(name) &&
        !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name),
        'filename','文件名含不支持的字符或过长，请重命名后重试。')
    requireValid(Number.isInteger(size) && size >= 0 && size <= MAX,'size','请选择不超过 32 MiB 的文件。')
}
async function publicCard(bytes) {
    try {
        if (bytes.length > 4096) throw Error()
        const [version,name,ek,sk] = JSON.parse(decode(bytes))
        checkName(name)
        if (version !== 'JYP1' || !same(utf(JSON.stringify([version,name,ek,sk])),bytes) || ek === sk) throw Error()
        const enc = await decodeKey('spki',ek,ENC,'encrypt')
        const sig = await decodeKey('spki',sk,SIG,'verify')
        for (const key of [enc,sig]) {
            if (key.algorithm.modulusLength !== 2048 || hex(key.algorithm.publicExponent) !== '010001') throw Error()
        }
        if (ek !== await encodeKey('spki',enc) || sk !== await encodeKey('spki',sig)) throw Error()
        return {name,enc,sig,card:bytes,id:await digest(bytes)}
    } catch { throw new Rejected('card','公钥名片格式无效，请选择对方导出的 .jpub 文件。') }
}
async function identity(name) {
    checkName(name)
    const [a,b] = await Promise.all([
        web.generateKey(rsaParams(ENC),true,['encrypt','decrypt']),
        web.generateKey(rsaParams(SIG),true,['sign','verify'])
    ])
    const card = utf(JSON.stringify(['JYP1',name,await encodeKey('spki',a.publicKey),await encodeKey('spki',b.publicKey)]))
    return {...await publicCard(card),dec:a.privateKey,sign:b.privateKey}
}
async function signature(actor,data) {
    return new Uint8Array(await web.sign(pss,actor.sign,data))
}
async function keysForBackup(password,salt) {
    const source = await web.importKey('raw',utf(password),'PBKDF2',false,['deriveBits'])
    const bits = new Uint8Array(await web.deriveBits({name:'PBKDF2',hash:HASH,salt,iterations:600000},source,384))
    try {
        const mac = await web.importKey('raw',bits.subarray(16),{name:'HMAC',hash:HASH},false,['sign','verify'])
        return {key:bits.slice(0,16),mac}
    } finally { bits.fill(0) }
}
async function backup(actor,password) {
    requireValid(password.trim().length >= 12,'password','请使用至少 12 个字符的独立长口令。')
    const salt = rand(16), nonce = rand(12)
    const {key,mac} = await keysForBackup(password,salt)
    const raw = utf(JSON.stringify([base64(actor.card),await encodeKey('pkcs8',actor.dec),await encodeKey('pkcs8',actor.sign)]))
    try {
        const data = join(utf('JYK1'),salt,nonce,sm4(key,nonce,raw))
        return join(data,new Uint8Array(await web.sign('HMAC',mac,data)))
    } finally { key.fill(0); raw.fill(0) }
}
async function restore(bytes,password) {
    let key,raw
    try {
        if (bytes.length < 65 || bytes.length > 16384 || !same(bytes.subarray(0,4),utf('JYK1'))) throw Error()
        const keys = await keysForBackup(password,bytes.subarray(4,20))
        key = keys.key
        if (!await web.verify('HMAC',keys.mac,bytes.subarray(-32),bytes.subarray(0,-32))) throw Error()
        raw = sm4(key,bytes.subarray(20,32),bytes.subarray(32,-32))
        const [card,dec,sign] = JSON.parse(decode(raw))
        const actor = await publicCard(from64(card))
        actor.dec = await web.importKey('pkcs8',from64(dec),rsaParams(ENC),true,['decrypt'])
        actor.sign = await web.importKey('pkcs8',from64(sign),rsaParams(SIG),true,['sign'])
        const sample = rand(32)
        const encrypted = await web.encrypt({name:ENC},actor.enc,sample)
        if (!same(sample,new Uint8Array(await web.decrypt({name:ENC},actor.dec,encrypted))) ||
            !await web.verify(pss,actor.sig,await signature(actor,sample),sample)) throw Error()
        return actor
    } catch { throw new Rejected('backup','口令不正确或备份损坏，未载入身份。') }
    finally { key?.fill(0); raw?.fill(0) }
}

const MAGIC = utf('JYF1'), ACK = utf('JYR1')
const HEADER = 128, KEY_END = 384, RSA_BYTES = 256
const ticket = packet => hex(packet.subarray(4,20))
async function seal(sender,recipient,name,file) {
    checkFile(name,file.length)
    requireValid(!same(sender.id,recipient.id),'same','收发双方需要不同的身份。')
    const filename = utf(name), challenge = rand(32), nonce = rand(12), key = rand(16)
    const header = join(MAGIC,rand(16),sender.id,recipient.id,nonce,await digest(challenge))
    const hash = await digest(file)
    const raw = join(new Uint8Array([filename.length]),filename,hash,challenge,file)
    try {
        const cipher = sm4(key,nonce,raw)
        const wrapped = new Uint8Array(await web.encrypt({name:ENC,label:header},recipient.enc,key))
        const signed = join(header,wrapped,cipher)
        const packet = join(signed,await signature(sender,signed))
        return {packet,hash,packetHash:await digest(packet)}
    } finally { raw.fill(0); key.fill(0); challenge.fill(0) }
}
async function authenticate(sender,recipient,packet) {
    requireValid(packet.length >= 706 && packet.length <= MAX_PACKET && same(packet.subarray(0,4),MAGIC),
        'format','信封长度或版本错误，请重新选择完整的 .jyf 文件。')
    requireValid(same(sender.id,packet.subarray(20,52)) && same(recipient.id,packet.subarray(52,84)),
        'party','收发双方的指纹不匹配，请核对身份和名片。')
    requireValid(await web.verify(pss,sender.sig,packet.subarray(-RSA_BYTES),packet.subarray(0,-RSA_BYTES)),
        'signature','发件人签名无效，信封可能已被改动。')
}
async function openPacket(sender,recipient,packet,received) {
    await authenticate(sender,recipient,packet)
    requireValid(!received.has(ticket(packet)),'repeat','这份信封已签收。可在原记录中重新导出回执。')
    let key,raw
    try {
        const header = packet.subarray(0,HEADER)
        key = new Uint8Array(await web.decrypt({name:ENC,label:header},recipient.dec,packet.subarray(HEADER,KEY_END)))
        raw = sm4(key,header.subarray(84,96),packet.subarray(KEY_END,-RSA_BYTES))
        const n = raw[0], offset = 65+n
        if (n === 0 || offset > raw.length) throw Error()
        const name = decode(raw.subarray(1,1+n))
        checkFile(name,raw.length-offset)
        const hash = raw.slice(1+n,33+n)
        const challenge = raw.slice(33+n,offset)
        const actualHash = await digest(raw.subarray(offset))
        if (!same(await digest(challenge),header.subarray(96,128)) || !same(actualHash,hash)) throw Error()
        return {name,hash,actualHash,challenge,file:raw.slice(offset),packetHash:await digest(packet),id:ticket(packet)}
    } catch { throw new Rejected('content','无法解封或内容校验失败，未交付文件。') }
    finally { key?.fill(0); raw?.fill(0) }
}
async function accept(recipient,opened,received) {
    requireValid(!received.has(opened.id),'repeat','这份信封已签收。')
    const payload = join(ACK,opened.packetHash,opened.challenge)
    const receipt = join(payload,await signature(recipient,payload))
    received.add(opened.id)
    return receipt
}
async function confirmReceipt(sender,recipient,packet,receipt) {
    await authenticate(sender,recipient,packet)
    requireValid(receipt.length === 324 && same(receipt.subarray(0,4),ACK),'receipt','回执格式不正确。')
    requireValid(await web.verify(pss,recipient.sig,receipt.subarray(68),receipt.subarray(0,68)),
        'ackSig','收件人回执签名无效。')
    requireValid(same(await digest(packet),receipt.subarray(4,36)) &&
        same(await digest(receipt.subarray(36,68)),packet.subarray(96,128)),
        'binding','签名有效，但回执与本次信封不匹配。')
    return true
}
