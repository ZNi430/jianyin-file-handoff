const now = () => Date.now()
const fp = a => hex(a.id)
const ARCHIVE_LIMIT = 512 * MiB
const INDEX_LIMIT = 16 * MiB
const readU32 = b => new DataView(b.buffer,b.byteOffset,4).getUint32(0)
function word(n) {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setUint32(0,n)
    return b
}
let db,session
const emptyBook = () => ({contacts:[],entries:[],refusals:[],created:now()})
function startStorage(){
    return new Promise((resolve,reject)=>{
        const req = indexedDB.open('JianYin.Local.2',1)
        req.onupgradeneeded=()=>{
            req.result.createObjectStore('accounts',{keyPath:'id'})
            req.result.createObjectStore('mail')
        }
        req.onblocked=()=>reject(new Error('其他页面正在使用旧版本，请关闭后重试。'))
        req.onerror=()=>reject(req.error)
        req.onsuccess=()=>{
            db=req.result
            db.onversionchange=()=>db.close()
            resolve()
        }
    })
}
function readStore(table,id) {
    return new Promise((resolve,reject)=>{
        const store=db.transaction(table,'readonly').objectStore(table)
        const q=id===undefined ? store.getAll() : store.get(id)
        q.onerror=()=>reject(q.error)
        q.onsuccess=()=>resolve(q.result)
    })
}
function putLocal(account,previous,mail=[],purge=[]){
    return new Promise((resolve,reject)=>{
        const tx=db.transaction(['accounts','mail'],'readwrite')
        const people=tx.objectStore('accounts'),packets=tx.objectStore('mail')
        const op=people.get(account.id)
        let problem
        op.onsuccess=()=>{
            try {
                if ((op.result?.rev ?? 0)!==previous) {
                    problem=previous ? new Rejected('stale','另一个窗口已更新记录，请重新解锁。') :
                        new Rejected('exists','此身份已在本机，请直接解锁。为避免覆盖，未导入备份。')
                    tx.abort()
                    return
                }
                for(const [hash,packet] of mail) packets.put(packet,account.id+'/'+hash)
                for(const hash of purge) packets.delete(account.id+'/'+hash)
                people.put(account)
            } catch(e){problem=e;tx.abort()}
        }
        tx.oncomplete=()=>resolve()
        tx.onabort=()=>reject(problem || tx.error || Error('写入失败'))
    })
}
async function encodeBook(v,book) {
    const bytes=utf(JSON.stringify(book))
    requireValid(bytes.length<=INDEX_LIMIT,'capacity','本机索引已满，请先导出工作区备份并清理旧记录。')
    const nonce=rand(12)
    const rev=v.record.rev+1
    try {
        const body=sm4(v.keys.key,nonce,bytes)
        const mac=new Uint8Array(await web.sign('HMAC',v.keys.mac,
            join(utf('JYDB2'),v.actor.id,word(rev),nonce,body)))
        return {...v.record,rev,nonce,body,mac}
    } finally {bytes.fill(0)}
}
async function openVault(record,password){
    const actor=await restore(record.protectedKey,password)
    const keys=await keysForBackup(password,record.salt)
    requireValid(record.id===fp(actor) && record.label===actor.name && await web.verify('HMAC',keys.mac,record.mac,
        join(utf('JYDB2'),actor.id,word(record.rev),record.nonce,record.body)),
        'index','工作区校验失败。请保留当前数据，改在独立浏览器中恢复可信备份。')
    const raw=sm4(keys.key,record.nonce,record.body)
    try {
        const book=JSON.parse(decode(raw))
        const contacts=new Map()
        for (const row of book.contacts) {
            const card=await publicCard(from64(row.card))
            requireValid(row.id===fp(card) && row.label===card.name,'index','备份中名片与指纹不一致。')
            contacts.set(row.id,card)
        }
        return {actor,keys,record,book,contacts}
    } finally {raw.fill(0)}
}
async function newVault(actor,password,protectedKey){
    const id=fp(actor)
    requireValid(!await readStore('accounts',id),'exists','此身份已保存在本机，请选择它并解锁。')
    const record={id,label:actor.name,protectedKey:protectedKey || await backup(actor,password),salt:rand(16),rev:0}
    const v={actor,keys:await keysForBackup(password,record.salt),record,book:emptyBook(),contacts:new Map()}
    v.record=await encodeBook(v,v.book)
    await putLocal(v.record,0)
    return v
}
async function commit(change,mail=[],purge=[]){
    const v=session
    const next=structuredClone(v.book)
    change(next)
    const record=await encodeBook(v,next)
    await putLocal(record,v.record.rev,mail,purge)
    v.record=record
    v.book=next
}
async function loadMail(hash,uid=session.record.id){
    const packet=await readStore('mail',uid+'/'+hash)
    requireValid(packet && hex(await digest(packet))===hash,'missing','本机信封缺失或损坏，请重新导入原信封。')
    return packet
}
async function changePass(oldPwd,pwd) {
    const v=session
    await restore(v.record.protectedKey,oldPwd)
    const salt=rand(16)
    const keys=await keysForBackup(pwd,salt)
    const protectedKey=await backup(v.actor,pwd)
    const record=await encodeBook({...v,keys,record:{...v.record,protectedKey,salt}},v.book)
    await putLocal(record,v.record.rev)
    v.keys.key.fill(0)
    v.keys=keys
    v.record=record
}
async function archive() {
    const {record,book}=session
    const sections=[utf('JYB2'),word(record.rev),word(record.protectedKey.length),record.protectedKey,
        record.salt,record.nonce,record.mac,word(record.body.length),record.body]
    const items=book.entries.filter(e=>!e.purged)
    const size=items.reduce((n,e)=>n+e.bytes+4,sections.reduce((n,b)=>n+b.length,0))
    requireValid(size<=ARCHIVE_LIMIT,'capacity','完整备份上限为 512 MiB。请先另存已完成的信封，再在详情中移除相应的本机副本。')
    for(const e of items) {
        const packet=await loadMail(e.hash)
        sections.push(word(packet.length),new Blob([packet]))
    }
    return new Blob(sections,{type:'application/octet-stream'})
}
async function unpack(file,pwd){
    requireValid(file.size<=ARCHIVE_LIMIT,'size','备份不能超过 512 MiB。')
    let i=0
    async function take(n){
        requireValid(n>=0 && i+n<=file.size,'archive','备份不完整，请重新复制。')
        const b=new Uint8Array(await file.slice(i,i+n).arrayBuffer())
        i+=n
        return b
    }
    async function chunk(max){
        const len=readU32(await take(4))
        requireValid(len>0 && len<=max,'archive','备份结构无效。')
        return take(len)
    }
    const magic=decode(await take(4))
    if(magic==='JYK1' && file.size<=16384){
        const data=new Uint8Array(await file.arrayBuffer())
        return newVault(await restore(data,pwd),pwd,data)
    }
    requireValid(magic==='JYB2','archive','请选择本人的 .jybox 或 .jkey 文件。')
    const rev=readU32(await take(4)), protectedKey=await chunk(16384)
    requireValid(rev>0 && rev<0xffffffff,'archive','工作区版本无效。')
    const actor=await restore(protectedKey,pwd)
    const id=fp(actor)
    requireValid(!await readStore('accounts',id),'exists','本机已有同一身份，不能用备份覆盖。请在另一浏览器配置中导入。')
    const record={id,label:actor.name,rev,protectedKey,salt:await take(16),nonce:await take(12),
        mac:await take(32),body:await chunk(INDEX_LIMIT)}
    const v=await openVault(record,pwd)
    const packets=[]
    for(const row of v.book.entries){
        if(row.purged)continue
        const packet=await chunk(MAX_PACKET)
        requireValid(packet.length===row.bytes && hex(await digest(packet))===row.hash,'archive','备份中的信封校验失败，未导入。')
        packets.push([row.hash,packet])
    }
    requireValid(i===file.size,'archive','备份有额外数据，未导入。')
    await putLocal(record,0,packets)
    return v
}
