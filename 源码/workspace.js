const rowFor = hash => session.book.entries.find(e=>e.hash===hash)
const cardFor = id => session.book.contacts.find(c=>c.id===id)
const rejectedReasons = {
    format:'信封格式不符', party:'收发身份不符', signature:'发件签名无效', content:'解封校验失败',
    repeat:'重复导入', receipt:'回执格式不符', ackSig:'回执签名无效', binding:'回执不匹配',
    unknown:'发件人未确认', unmatched:'未找到原信封', blocked:'联系人已停用', self:'本人的名片',
    card:'名片格式不符', size:'文件大小超限', origin:'不是本人的发件', missing:'本机信封不可用'
}
function trusted(id) {
    const card=cardFor(id)
    requireValid(!!card,'unknown','没有对应的可信名片。请先导入对方的 .jpub 文件，核对完整指纹后再试。')
    requireValid(!card.paused,'blocked','该联系人的名片已停用。如需继续，请在联系人中重新核对指纹。')
    return session.contacts.get(id)
}
async function trust(person) {
    const id=fp(person)
    requireValid(id!==session.record.id,'self','这是本人的名片，请选择对方的公钥名片。')
    requireValid(!cardFor(id) || cardFor(id).paused,'repeat','此名片已在联系人中。')
    const saved={id,label:person.name,card:base64(person.card),time:now(),paused:false}
    await commit(book=>{
        book.contacts=book.contacts.filter(c=>c.id!==id)
        book.contacts.unshift(saved)
    })
    session.contacts.set(id,person)
}
async function compose(peerId,file){
    const peer=trusted(peerId)
    checkFile(file.name,file.size)
    const clear=new Uint8Array(await file.arrayBuffer())
    try {
        const sealed=await seal(session.actor,peer,file.name,clear)
        const hash=hex(sealed.packetHash)
        const entry={flow:'out',time:now(),hash,id:ticket(sealed.packet),peer:peerId,name:file.name,
            size:clear.length,bytes:sealed.packet.length,plainHash:hex(sealed.hash)}
        await commit(b=>b.entries.unshift(entry),[[hash,sealed.packet]])
        return entry
    } finally {clear.fill(0)}
}
async function ingestEnvelope(packet,hash){
    const uid=session.record.id
    requireValid(packet.length>=706 && packet.length<=MAX_PACKET && same(packet.subarray(0,4),MAGIC),
        'format','信封缺失内容或版本不符，请让发件人重新复制原信封。')
    const from=hex(packet.subarray(20,52)),to=hex(packet.subarray(52,84))
    requireValid(from!==to && (to===uid || from===uid),'party','当前身份不在信封的收发双方中。请核对收件账户，或请对方检查名片。')
    const outgoing=uid===from
    const peer=outgoing?to:from
    const known=rowFor(hash)
    if(known){
        const local=await readStore('mail',uid+'/'+hash)
        if(known.purged || !local || hex(await digest(local))!==hash){
            await commit(b=>{b.entries.find(e=>e.hash===hash).purged=false},[[hash,packet]])
            return {row:rowFor(hash),message:'已补回本机的信封副本，保留原签收状态。'}
        }
        throw new Rejected('repeat',known.ack?'这份信封已有签收记录，未重复签收。可在原记录中导出回执。':'这份信封已在工作区。请打开原记录继续处理。')
    }
    const person=trusted(peer)
    const id=ticket(packet)
    const entry={flow:outgoing?'out':'in',time:now(),hash,id,peer,bytes:packet.length}
    if(outgoing) {
        await authenticate(session.actor,person,packet)
        entry.name='已导入的发件信封'
        entry.recovered=true
    } else {
        const out=await openPacket(person,session.actor,packet,new Set())
        entry.name=out.name
        entry.size=out.file.length
        entry.plainHash=hex(out.hash)
        out.file.fill(0)
        out.challenge.fill(0)
    }
    requireValid(!session.book.entries.some(e=>e.id===id && e.peer===peer && e.flow===entry.flow),
        'repeat','同一交接编号已存在，未新建记录。')
    await commit(b=>b.entries.unshift(entry),[[hash,packet]])
    return {row:entry,message:outgoing?'已核实本人的发件签名，可以继续核对回执。':'信封已通过验签，原件可保存。签收前请核对文件信息。'}
}
async function openStored(e) {
    requireValid(e.flow==='in' && !e.purged,'missing','请先重新导入原信封。')
    const packet=await loadMail(e.hash)
    const out=await openPacket(session.contacts.get(e.peer),session.actor,packet,new Set())
    requireValid(hex(out.actualHash)===e.plainHash && out.name===e.name && out.id===e.id,'content','原件未通过校验，没有保存文件。')
    return out
}
async function issueReceipt(hash){
    const e=rowFor(hash)
    requireValid(e && !e.ack && e.flow==='in','repeat','已签收，请在详情中重新导出原回执。')
    trusted(e.peer)
    const opened=await openStored(e)
    opened.file.fill(0)
    const ack=await accept(session.actor,opened,new Set())
    opened.challenge.fill(0)
    const receiptHash=hex(await digest(ack))
    await commit(b=>Object.assign(b.entries.find(item=>item.hash===hash),
        {ack:base64(ack),ackAt:now(),receiptHash}))
    return rowFor(hash)
}
async function ingestReceipt(raw,expected){
    requireValid(raw.length===324 && same(raw.subarray(0,4),ACK),'receipt','请选择收件人生成的完整 .jyr 回执。')
    const hash=hex(raw.subarray(4,36))
    const entry=rowFor(expected || hash)
    requireValid(entry && entry.flow==='out','unmatched','当前身份没有对应的发件记录。请先导入本人保存的原信封，再核对回执。')
    requireValid(!entry.purged,'missing','原信封已从本机移除。请先导入保存的 .jyf，再核对回执。')
    const peer=trusted(entry.peer)
    const packet=await loadMail(entry.hash)
    await confirmReceipt(session.actor,peer,packet,raw)
    requireValid(!entry.ack,'repeat','这份信封已有有效回执，保留原核验记录。')
    const receiptHash=hex(await digest(raw))
    await commit(b=>Object.assign(b.entries.find(e=>e.hash===hash),
        {ack:base64(raw),ackAt:now(),receiptHash}))
    return {row:rowFor(hash),message:'回执与发件信封匹配，已核验收件人签名。'}
}
async function inspectImport(file,expected=''){
    let hash='', link=expected, type='文件'
    const suffix=file.name.split('.').pop().toLowerCase()
    try {
        requireValid(file.size<=MAX_PACKET,'size','导入文件超出单个信封的大小上限。')
        const raw=new Uint8Array(await file.arrayBuffer())
        hash=hex(await digest(raw))
        const magic=hex(raw.subarray(0,4))
        if(expected || suffix==='jyr' || magic===hex(ACK)) {
            type='签收回执'
            if(!link && raw.length===324)link=hex(raw.subarray(4,36))
            return await ingestReceipt(raw,expected)
        }
        if(suffix==='jyf' || magic===hex(MAGIC)){
            type='信封'
            link=hash
            return await ingestEnvelope(raw,hash)
        }
        if(suffix==='jpub'){
            type='公钥名片'
            const contact=await publicCard(raw)
            requireValid(fp(contact)!==session.record.id,'self','这是自己的名片，请导入对方的名片。')
            return {contact}
        }
        throw new Rejected('unsupported','只接收 .jyf 信封、.jyr 回执或 .jpub 名片。普通文件请用“新建信封”。')
    } catch(e){
        if(!(e instanceof Rejected) || !rejectedReasons[e.code])throw e
        const item={id:hex(rand(12)),time:now(),type,code:e.code,reason:e.message,
            file:file.name.slice(0,255),bytes:file.size,hash,link:rowFor(link)?link:''}
        await commit(b=>{
            b.refusals.unshift(item)
            if(b.refusals.length>500)b.refusals.pop()
        })
        return {refused:item}
    }
}
async function auditEntry(e) {
    const packet=await loadMail(e.hash)
    const mine=session.actor, peer=session.contacts.get(e.peer)
    const [sender,recipient]=e.flow==='in'?[peer,mine]:[mine,peer]
    await authenticate(sender,recipient,packet)
    if(e.ack)await confirmReceipt(sender,recipient,packet,from64(e.ack))
    if(e.flow==='in') {
        const out=await openStored(e)
        out.file.fill(0)
        out.challenge.fill(0)
    }
    return true
}
