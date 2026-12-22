const $=s=>document.querySelector(s)
const main=$('#root'), box=$('#box'), picker=$('#picker')
const paths={
    mail:'M3 5h18v14H3zM3 6l9 7 9-7',
    inbox:'M3 14l3-10h12l3 10v6H3zM3 14h5l1 3h6l1-3h5',
    plus:'M5 12h14M12 5v14',
    out:'M3 11 21 3l-7 18-3-8-8-2zM11 13 21 3',
    arrow:'M4 12h16M14 6l6 6-6 6',
    next:'M9 5l7 7-7 7',
    clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2',
    ok:'M4 12l5 5L20 6',
    done:'M21 11a9 9 0 1 1-5-7M8 11l4 4 9-10',
    x:'M5 5l14 14M5 19 19 5',
    users:'M9 4a4 4 0 1 0 .01 0M2 20v-1q0-5 7-5t7 5v1M16 5q6 3 0 6M18 14q4 1 4 6',
    block:'M12 3a9 9 0 1 0 .01 0M5.7 5.7 18.3 18.3',
    setup:'M4 7h8m4 0h4M4 17h4m4 0h8M14 5a2 2 0 1 0 .01 0M10 15a2 2 0 1 0 .01 0',
    help:'M12 3a9 9 0 1 0 .01 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17h.01',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    up:'M4 15v5h16v-5M12 15V3M7 8l5-5 5 5',
    down:'M4 15v5h16v-5M12 3v12M7 10l5 5 5-5',
    file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4',
    search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
    seal:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8.5 11.5 11 14l4.5-5',
    card:'M3 4h18v16H3zM8.5 8a2 2 0 1 0 .01 0M5 16q4-4 7 0M14 9h4M14 13h4',
    receipt:'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 10h6M9 14h4',
    usb:'M7 9h10v9q0 4-5 4t-5-4zM9 9V2h6v7M12 15h.01',
    key:'M15 3a6 6 0 1 1-2 11.65L8 20H3v-5l6.2-6.2A6 6 0 0 1 15 3M16 8h.1',
    folder:'M3 7V5q0-1 1-1h6l2 3h8q1 0 1 1v10q0 2-2 2H5q-2 0-2-2zM3 10h18',
    menu:'M4 6h16M4 12h16M4 18h16',
    detail:'M5 6h.01M9 6h10M5 12h.01M9 12h10M5 18h.01M9 18h10'
}
const ic=k=>k?`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`:''
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const time=t=>new Date(t).toLocaleString('sv-SE',{hour12:false}).slice(0,16)
const size=n=>n==null?'原件大小未知':n<1024?n+' 字节':n<MiB?(n/1024).toFixed(1)+' KiB':(n/MiB).toFixed(2)+' MiB'
const fmt=id=>id.toUpperCase().match(/.{1,8}/g).join(' ')
const brief=id=>id.slice(0,8).toUpperCase()
const btn=(a,t,i='',cls='button',v='')=>`<button type="button" class="${cls}" data-a="${a}" data-v="${v}">${ic(i)}${t}</button>`
const primary=(a,t,i='',v='')=>btn(a,t,i,'button primary',v)
const link=(a,t,i='',v='')=>btn(a,t,i,'link',v)
const close=`<button type="button" class="square" aria-label="关闭" data-a="close">${ic('x')}</button>`
const mark=`<span class="logo"><svg aria-hidden="true" viewBox="0 0 42 42"><use href="#logo"/></svg>缄印</span>`
const smallNote=(t,i='seal',kind='blue')=>`<div class="notice ${kind}">${ic(i)}<div>${t}</div></div>`
const flag=(t,cla='blue')=>`<span class="tag ${cla}">${t}</span>`
const avatar=n=>`<span class="avatar">${esc([...n][0])}</span>`
const boxFile=(name,desc,icon='file')=>`<div class="fileline"><span class="fileicon">${ic(icon)}</span><div><strong>${esc(name)}</strong><small>${esc(desc)}</small></div></div>`
const finger=(s,title='完整名片指纹')=>`<div class="finger"><small>${title}</small><code>${fmt(s)}</code></div>`
const input=(id,title,placeholder='',password=false)=>`<label>${title}<input id="${id}" type="${password?'password':'text'}" maxlength="${password?256:24}" placeholder="${placeholder}" autocomplete="${password?'new-password':'off'}" spellcheck="false" required></label>`
const brandSub='离线文件交接'
let accounts=[],view='all',direction='all',query='',pickerJob,authId='',fileToRestore,pendingCard,attachment,recipientId=''
let busy=false,lastUse=now(),toastTimer,screen='new',currentPage=0
const pages={all:'收发记录',inbox:'待我签收',waiting:'等待回执',done:'已完成',people:'联系人',refused:'拒收记录',settings:'备份与设置'}
const status=e=>e.ack?'done':e.flow==='out'?'waiting':'inbox'
const statusTag=e=>flag(pages[status(e)],e.ack?'green':e.flow==='in'?'amber':'blue')
function glyphArt() {
    const arcs=Array.from({length:33},(_,i)=>`<path d="M-20 ${160+i*6}C110 ${80+i*5} 330 ${310+i*4} 640 ${30+i*6}" />`).join('')
    return `<svg viewBox="0 0 600 340" class="emblem" aria-hidden="true">
    <defs><linearGradient id="env" x1=".6" y1="0" x2=".3" y2="1"><stop stop-color="#89c7ff"/><stop offset="1" stop-color="#3e7dea"/></linearGradient>
    <linearGradient id="front" x1="0" y1=".3" x2="1" y2=".7"><stop stop-color="#ebf6ff"/><stop offset="1" stop-color="#9cc6fa"/></linearGradient>
    <linearGradient id="seal" x1=".3" y1="0" x2=".9" y2="1"><stop stop-color="#76baff"/><stop offset="1" stop-color="#1253ce"/></linearGradient></defs>
    <g fill="none" stroke="#8dc1ff" opacity=".38" stroke-width=".8">${arcs}</g>
    <g transform="rotate(-9 300 165)">
    <path fill="#0c348f" opacity=".38" d="M146 151 290 58 448 151V317H146Z"/>
    <path fill="url(#env)" stroke="#b6d7ff" stroke-width="1.4" d="M136 128 289 19Q300 11 311 19L464 128V285H136Z"/>
    <rect x="163" y="58" width="274" height="203" fill="#f9fcff" rx="10"/>
    <g fill="#c1d9fb"><rect x="190" y="91" width="64" height="10" rx="3" fill="#5d92e4"/><rect x="190" y="117" width="208" height="6" rx="2"/><rect x="190" y="134" width="143" height="6" rx="2"/></g>
    <path d="M136 128 310 224 145 297Q136 297 136 287Z" fill="#b5d7ff"/>
    <path d="M464 128 292 224 456 297Q464 297 464 287Z" fill="#86b9fa"/>
    <path d="M139 294 285 199Q300 189 315 199L461 294Q458 298 450 298H149Q142 298 139 294" fill="url(#front)" stroke="#e1f1ff"/>
    <circle cx="301" cy="209" r="45" fill="#3270c0" opacity=".25"/>
    <circle cx="300" cy="204" r="44" fill="url(#seal)" stroke="#f7fbff" stroke-width="2"/>
    <circle cx="300" cy="204" r="36" stroke="#c1e0ff" fill="none"/>
    <path d="M284 204l10 10 22-22" fill="none" stroke="white" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`
}
function toast(msg){
    clearTimeout(toastTimer)
    $('#notice').textContent=msg
    $('#notice').className='show'
    toastTimer=setTimeout(()=>$('#notice').className='',4200)
}
function modal(title,body,actions='',drawer=false){
    $('#notice').className=''
    if(box.querySelector('#working'))document.body.append($('#working'))
    box.className=drawer?'drawer':''
    box.innerHTML=`<div class="dialogHead"><h2 id="dialogTitle">${title}</h2>${close}</div>
        <section class="dialogBody">${body}<div class="problem" role="alert"></div></section>
        ${actions?`<div class="dialogFoot">${actions}</div>`:''}`
    if(!box.open)box.showModal()
    box.querySelector('.dialogBody').scrollTop=0
    box.querySelector('input:not([type=checkbox])')?.focus()
}
function dismiss(){
    if(box.querySelector('#working'))document.body.append($('#working'))
    if(box.open)box.close()
    box.innerHTML=''
    pendingCard=attachment=pickerJob=null
    recipientId=''
    picker.value=''
}
function issue(t) {
    const target=box.open?box.querySelector('.problem'):main.querySelector('.problem')
    if(target){
        target.innerHTML=smallNote(esc(t),'block','red')
        target.scrollIntoView({block:'nearest'})
    }else toast(t)
}
function ask(title,description,act,go,v='') {
    modal(title,`<p>${description}</p>`,btn('close','取消')+primary(act,go,'',v))
}
function save(name,data){
    const blob=data instanceof Blob?data:new Blob([data],{type:'application/octet-stream'})
    const a=document.createElement('a')
    a.download=name
    a.href=URL.createObjectURL(blob)
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    const tip='已请求下载「'+name+'」。请在浏览器下载列表中确认。'
    if(box.open){
        const foot=box.querySelector('.dialogFoot')
        let note=foot.querySelector('.downloadNote')
        if(!note){
            note=document.createElement('small')
            note.className='downloadNote'
            note.setAttribute('role','status')
            foot.prepend(note)
        }
        note.textContent=tip
    }else toast(tip)
}
function choose(type,accept='',v=''){
    pickerJob={type,v}
    picker.value=''
    picker.accept=accept
    picker.click()
}
async function loadLogin(s,id){
    accounts=(await readStore('accounts')).map(({label,id})=>({label,id})).sort((a,b)=>a.label.localeCompare(b.label,'zh'))
    authId=id || accounts[0]?.id || ''
    screen=s || (accounts.length?'unlock':'new')
    renderLogin()
}
function renderLogin(){
    const user=accounts.find(a=>a.id===authId)
    const restoreMode=screen==='restore'
    const unlock=screen==='unlock' && user
    const heading=unlock?'解锁工作区':restoreMode?'恢复本机身份':'创建本机身份'
    const desc=unlock?'解锁后查看联系人、文件和签收记录。':restoreMode?'使用自己的备份恢复。导入不会覆盖已有身份。':'两人各自在自己的电脑上创建身份。'
    const identityPick=unlock?`<label>本机身份<select id="loginId">${accounts.map(a=>`<option value="${a.id}" ${a.id===user.id?'selected':''}>${esc(a.label)}　${brief(a.id)}</option>`).join('')}</select></label>`:''
    const keyPick=restoreMode?`<div class="chooseBackup">${btn('pickBackup',fileToRestore?'更换备份':'选择备份文件','folder')}<small>${fileToRestore?esc(fileToRestore.name):'.jybox 工作区或 .jkey 身份备份'}</small></div>`:''
    main.innerHTML=`<div class="gate">
    <section class="brandpane"><div>${mark}</div><div class="headline"><h1>${brandSub}</h1>
    <p>用 U 盘传递加密信封，<br>用收件人的签名回执确认交接。</p></div>
    ${glyphArt()}<div class="local">${ic('lock')} 无需联网，私钥留在本机</div></section>
    <section class="signin"><div class="signinTop"><span class="mobileMark">${mark}</span>${link('guide','使用指南','help')}</div>
    <div class="form"><h2>${heading}</h2><p>${desc}</p>
    <form id="loginForm">
    ${identityPick}${keyPick}
    ${unlock||restoreMode?'':input('personName','显示名称','填写对方能认出的名字')}
    ${input('pass',restoreMode?'备份口令':'解锁口令',unlock?'输入本机身份口令':restoreMode?'输入备份时的口令':'至少 12 个字符，建议使用长口令',true)}
    ${unlock||restoreMode?'':input('confirmPass','确认口令','再次输入解锁口令',true)}
    <div class="problem" role="alert"></div>
    <button type="submit" class="button primary large" id="enter">${unlock?'解锁':restoreMode?'导入并解锁':'创建并进入'}${ic('arrow')}</button>
    </form><div class="loginLinks">
    ${screen!=='unlock' && accounts.length?link('unlockMode','返回解锁'):''}
    ${screen!=='new'?link('createMode','创建新身份','plus'):''}
    ${screen!=='restore'?link('restoreMode','从备份恢复','folder'):''}</div>
    </div>
    <footer>请固定使用同一浏览器并及时备份。清除浏览器数据会移除本机工作区。</footer></section></div>`
    $('#loginForm').onsubmit=e=>{e.preventDefault();execute(login)}
    $('#loginId')?.addEventListener('change',e=>{authId=e.target.value;$('#pass').value=''})
}
async function login(){
    const pwd=$('#pass').value
    requireValid(pwd.length>0,'pass','请输入口令。')
    if(screen==='new'){
        const name=$('#personName').value.trim()
        checkName(name)
        requireValid(pwd.trim().length>=12 && $('#confirmPass').value===pwd,'pass','请确认两次输入相同，且口令至少 12 个字符。')
        requireValid(!accounts.some(x=>x.label===name),'exists','本机已有同名身份。请解锁已有身份或使用不同的名称。')
        session=await newVault(await identity(name),pwd)
    } else if(screen==='restore'){
        requireValid(fileToRestore,'backup','请先选择本人的备份文件。')
        session=await unpack(fileToRestore,pwd)
    } else {
        const record=await readStore('accounts',authId)
        requireValid(record,'account','未找到该身份。请刷新页面。')
        session=await openVault(record,pwd)
    }
    lastUse=now()
    fileToRestore=null
    navigate('all')
    if(screen==='new')welcome()
}
function welcome(){
    modal('本机身份已创建',
        boxFile(session.actor.name,'请让对方逐组核对下面的指纹','card')+
        finger(session.record.id,'我的完整名片指纹')+
        `<p>先保存一份自己的加密备份，再把公钥名片交给对方。进入工作台后，可以导入对方的名片。</p>`+
        smallNote('只有 .jpub 名片可以交给对方。请单独保管 .jkey 备份和口令。','key','amber'),
        link('close','进入工作台')+btn('backupKey','备份我的身份','down')+primary('myCard','导出公钥名片','card'))
}
async function lock(message=''){
    const id=session?.record.id
    session?.keys.key.fill(0)
    session=null
    pendingCard=attachment=pickerJob=fileToRestore=null
    recipientId=query=''
    picker.value=''
    dismiss()
    main.innerHTML=''
    $('#notice').className=''
    await loadLogin('unlock',id)
    if(message)toast(message)
}


function navigate(next){
    view=next
    direction='all'
    query=''
    currentPage=0
    dismiss()
    render()
}
function navItem(id,symbol,count){
    return btn('nav',`<span>${pages[id]}</span>${count?`<b>${count}</b>`:''}`,symbol,'navItem '+(view===id?'chosen':''),id)
}
function render(){
    if(!session)return renderLogin()
    const a=session.actor,b=session.book, count=key=>b.entries.filter(e=>status(e)===key).length
    const listing=['all','inbox','waiting','done'].includes(view)
    const tools=view==='people'?btn('myCard','导出我的名片','card')+primary('addContact','添加联系人','plus'):
        view==='settings'?'':view==='refused'?btn('logReport','导出记录','down'):
        btn('import','导入信封或回执','up')+primary('new','新建信封','plus')
    main.innerHTML=`<div class="shell">
    <aside id="rail"><div class="railTop">${mark}<span>离线工作台</span></div>
    <nav>
    ${navItem('all','detail')}${navItem('inbox','inbox',count('inbox'))}${navItem('waiting','clock',count('waiting'))}${navItem('done','done')}
    <hr>${navItem('people','users')}${navItem('refused','block')}
    </nav>
    <div class="bottom">${navItem('settings','setup')}${btn('guide','使用指南','help','navItem')}</div>
    <div class="profile">${avatar(a.name)}<div><strong>${esc(a.name)}</strong><small>${brief(session.record.id)}</small></div>
    <button class="square" title="锁定并切换身份" aria-label="锁定并切换身份" data-a="lock">${ic('lock')}</button></div></aside>
    <main><header><div>${btn('menu','','menu','square mobileMenu')}<strong>${brandSub}</strong></div>
    <div class="righthead"><span>${ic('seal')} 仅本机存储</span>${btn('lock','锁定','lock','link quiet')}</div></header>
    <div class="page">
    <div class="heading"><h1>${pages[view]}</h1><div class="actions">${tools}</div></div>
    ${listing && !b.contacts.length?onboarding():''}
    ${view==='settings'?settingsPanel():`
    ${view==='refused'?smallNote('仅记录本机未接收的文件和原因，最多保留最近 500 条。记录不含被拒文件的内容。','block','amber'):''}
    ${view==='people'?`<section class="mycard"><div><h3>我的公钥名片</h3><p>${esc(a.name)}</p></div>${finger(session.record.id,'我的完整指纹')}</section>`:''}
    <div class="filters">${view==='all'?`<div class="tabs">${['all','in','out'].map((v,i)=>btn('dir',['全部','收到','发出'][i],'',direction===v?'active':'',v)).join('')}</div>`:'<span></span>'}
    <label class="search">${ic('search')}<input type="search" aria-label="搜索当前列表" placeholder="${view==='refused'?'搜索文件名、原因或摘要':view==='people'?'搜索姓名或指纹':'搜索文件、联系人或编号'}" id="query" value="${esc(query)}"></label></div>
    <section id="list"></section>`}
    </div></main><div id="shade" data-a="menu"></div></div>`
    if(view!=='settings'){
        $('#query').oninput=e=>{query=e.target.value;currentPage=0;refreshList()}
        refreshList()
    }
}
function onboarding(){
    return `<section class="first"><div class="introText"><h2>先和对方交换公钥名片</h2>
        <p>把自己的 .jpub 存到 U 盘，再导入对方的名片。<br>当面核对指纹后，就可以给对方发文件。</p>
        <div class="actions">${primary('myCard','导出我的名片','down')}${btn('addContact','导入对方名片','card')}</div></div>${glyphArt()}</section>`
}
function empty(title,desc='',i='inbox',action=''){
    return `<div class="empty"><span>${ic(i)}</span><h3>${title}</h3><p>${desc}</p>${action}</div>`
}
function refreshList(){
    const b=session.book, target=$('#list')
    const token=query.trim().toLowerCase()
    const matches=(...parts)=>parts.join(' ').toLowerCase().includes(token)
    const people=view==='people',logs=view==='refused'
    let items
    if(people){
        items=b.contacts.filter(c=>matches(c.label,c.id,fmt(c.id)))
    } else if(logs){
        items=b.refusals.filter(r=>matches(r.file,r.hash,r.reason,rejectedReasons[r.code]))
    } else {
        items=b.entries.filter(e=>(view==='all' || status(e)===view) && (direction==='all'||e.flow===direction) &&
            matches(e.name,e.id,e.hash,cardFor(e.peer)?.label,e.peer)).sort((a,b)=>(b.ackAt||b.time)-(a.ackAt||a.time))
    }
    if(!items.length){
        const t={
            all:['还没有交接记录','可以把信封、回执或公钥名片拖到窗口中导入。'],
            inbox:['没有待签收的信封','导入对方的 .jyf 信封后，可在这里核对并签收。'],
            waiting:['没有等待回执的信封','新建信封后，请把导出的 .jyf 交给收件人。'],
            done:['暂时没有已完成的交接','你签发回执或核验对方回执后，记录会出现在这里。'],
            people:['还没有联系人','导入对方的 .jpub 名片，核对指纹后即可添加。','users'],
            refused:['没有拒收记录','遇到签名无效、重复收件等情况时，可在这里查看原因。','seal']
        }[view]
        target.innerHTML=token||direction!=='all'?empty('没有匹配的记录','可更换关键词或切换筛选条件。','search',link('resetFilter','清除筛选')):empty(...t)
        return
    }
    const limit=10
    currentPage=Math.max(0,Math.min(currentPage,Math.ceil(items.length/limit)-1))
    const rows=items.slice(currentPage*limit,(currentPage+1)*limit)
    const list=people?['姓名','名片指纹开头','状态','核对时间','']:logs?['导入文件','原因','记录时间','']:['文件','对方','状态','最近更新','']
    const content=rows.map(e=>{
        if(people)return `<tr data-a="contact" data-v="${e.id}"><td><div class="person">${avatar(e.label)}<strong>${esc(e.label)}</strong></div></td><td><code>${brief(e.id)}</code></td><td>${e.paused?flag('已停用','grey'):flag('已核对','green')}</td><td>${time(e.time)}</td><td>${ic('next')}</td></tr>`
        if(logs)return `<tr data-a="refusal" data-v="${e.id}"><td>${boxFile(e.file,e.type+'　'+size(e.bytes),'block')}</td><td>${flag(rejectedReasons[e.code],'red')}</td><td>${time(e.time)}</td><td>${ic('next')}</td></tr>`
        const person=cardFor(e.peer)
        return `<tr data-a="detail" data-v="${e.hash}"><td>${boxFile(e.name,(e.flow==='in'?'收到':'发出')+'　'+brief(e.id)+(e.purged?'　已移除副本':''),e.flow==='in'?'inbox':'out')}</td><td><span class="label">${esc(person.label)}</span><small>${brief(person.id)}</small></td><td>${statusTag(e)}</td><td>${time(e.ackAt||e.time)}</td><td>${ic('next')}</td></tr>`
    }).join('')
    target.innerHTML=`<div class="tablebox"><table class="${logs?'logs':''}"><thead><tr>${list.map(t=>`<th>${t}</th>`).join('')}</tr></thead><tbody>${content}</tbody></table></div>
        <div class="pagination"><small>共 ${items.length} 条</small><div>${currentPage?link('prev','上一页'):''}<small>${currentPage+1} / ${Math.ceil(items.length/limit)}</small>${(currentPage+1)*limit<items.length?link('next','下一页'):''}</div></div>`
    target.querySelectorAll('tr[data-a]').forEach(tr=>{tr.tabIndex=0;tr.onkeydown=e=>{if(e.key==='Enter')tr.click()}})
}
function settingsPanel(){
    const n=session.book.entries.reduce((sum,e)=>sum+(e.purged?0:e.bytes),0)
    const row=(label,desc,act)=>`<section class="setting"><div><h3>${label}</h3><p>${desc}</p></div>${act}</section>`
    return `<div class="settings">
    <section><h2 class="wrap">${esc(session.actor.name)}</h2>${finger(session.record.id,'我的完整名片指纹')}
    <div class="actions">${btn('myCard','导出公钥名片','card')}${link('lock','锁定并切换身份','lock')}</div></section>
    ${row('完整工作区备份','保存身份、联系人、加密信封和交接记录。信封占用 '+size(n)+'。单次备份上限 512 MiB。',primary('archive','导出 .jybox','down'))}
    ${row('仅备份身份','保留解锁和签名所需的密钥，不含联系人或历史记录。备份和口令只供本人保管。',btn('backupKey','导出 .jkey','key'))}
    ${row('解锁口令','修改本机身份的解锁口令。已经导出的旧备份仍使用原口令。',btn('password','修改口令','lock'))}
    ${row('存储与锁定','连续 10 分钟无操作会锁定工作区。更换浏览器、迁移电脑或清理浏览器数据前，请保存完整备份。',link('guide','恢复说明','help'))}
    </div>`
}
function guide(){
    modal('两台电脑离线交接',
        `<div class="guide"><h3>1　各自建立身份</h3><p>两台电脑用 Edge 或 Chrome 打开同一份程序，各自在本机创建身份。用长口令保护 .jkey 备份，单独存放，别交给对方。</p>
        <h3>2　首次交换名片</h3><p>双方从「联系人」导出自己的 .jpub，再各自导入对方的名片。当面对照完整指纹，全部一致再确认。</p>
        <h3>3　发件人交出信封</h3><p>点「新建信封」，选联系人和原文件，密封后点「导出信封」。把下载的 .jyf 复制到 U 盘交给对方。工作区会保留原信封。</p>
        <h3>4　收件人带回回执</h3><p>导入 .jyf，通过检查后保存原件。确认签收并把 .jyr 回执拷回 U 盘。签收只说明确认收到，打开附件前还要判断内容是否可信。</p>
        <h3>5　发件人核对</h3><p>直接导入 .jyr，系统会查找对应的原信封并验签。也可以打开指定发件记录，只核对那一份。</p>
        <h3>更换电脑与恢复</h3><p>在「备份与设置」里导出 .jybox。在新电脑上选「从备份恢复」，输入备份时的口令。旧 .jkey 只恢复身份，之后要重加联系人、导入原信封。无痕浏览不适合长期存放记录。</p>
        <h3>文件范围</h3><p>单文件最多 32 MiB，文件名最多 255 个 UTF-8 字节。程序不会自动上传、发送或打开原件。下载的明文由你自行保管。</p></div>`,primary('close','知道了'),'drawer')
}


function confirmContact(person){
    const id=fp(person)
    pendingCard=person
    const old=cardFor(id)
    if(old && !old.paused)return contactDetail(id)
    const names=session.book.contacts.filter(c=>c.label===person.name && c.id!==id)
    modal('核对联系人',
        boxFile(person.name,'对方提供的公钥名片','card')+
        (names.length?smallNote('已有同名联系人，且指纹不同。请当面确认对方是否换过身份。新名片不会替换旧名片。','block','red'):'')+
        finger(id)+
        `<p>让对方打开「联系人」页。逐组对照对方屏幕上的完整指纹，任何一组不一致都请取消。</p>
        <label class="consent"><input type="checkbox" id="verified">我已通过可信渠道核对，全部字符一致</label>`,
        btn('close','取消')+primary('trust',old?'重新启用':'确认添加','ok'))
    $('[data-a="trust"]').disabled=true
    $('#verified').onchange=e=>{$('[data-a="trust"]').disabled=!e.target.checked}
}
function contactDetail(id){
    const card=cardFor(id)
    modal('联系人详情',
        boxFile(card.label,card.paused?'名片已停用':'核对时间　'+time(card.time),'card')+finger(id)+
        smallNote('停用后会保留历史交接，停止接受新文件或回执。重新启用需要再次核对指纹。','help'),
        card.paused?primary('resume','重新核对','seal',id):btn('pause','停用名片','block','button warning',id)+primary('writeTo','发给此人','out',id))
}
function importWindow(){
    modal('导入信封或回执',
        `<div class="dropbox" id="dropin">${ic('inbox')}<h3>拖入对方交来的文件</h3><p>支持 .jyf 信封和 .jyr 回执</p>${primary('chooseWire','选择文件','folder')}</div>
        <p>收到信封后，先检查收件身份和发件人签名。收到回执后，自动查找对应的原信封。</p>`,
        link('addContact','首次交接，先导入公钥名片','card'))
}
function composeWindow(){
    const people=session.book.contacts.filter(c=>!c.paused)
    if(!people.length){
        modal('还没有可用的收件人',`<p>请先用 U 盘交换公钥名片，核对指纹后再选择收件人。</p>`,btn('myCard','导出我的名片','down')+primary('addContact','添加联系人','card'))
        return
    }
    if(!people.some(c=>c.id===recipientId))recipientId=people.length===1?people[0].id:''
    const target=cardFor(recipientId)
    const selected=attachment?`<div class="selected">${boxFile(attachment.name,size(attachment.size))}${link('pickFile','更换')}</div>`:
        `<div class="dropbox" id="dropout">${ic('file')}<h3>将要交付的原件拖到这里</h3><p>单个文件不超过 32 MiB</p>${btn('pickFile','选择原件','folder')}</div>`
    modal('新建信封',
        `<label>收件人<select id="recipient"><option value="" disabled ${recipientId?'':'selected'}>选择已核对的联系人</option>${people.map(c=>`<option value="${c.id}" ${c.id===recipientId?'selected':''}>${esc(c.label)}　${brief(c.id)}</option>`).join('')}</select></label>
        ${target?`<details><summary>查看收件人完整指纹</summary>${finger(target.id)}</details>`:''}
        ${selected}${smallNote('密封后仅指定收件人能解封。请自行保留原件，下一步将导出信封到 U 盘。','lock')}`,
        btn('close','取消')+primary('seal','密封并签名','lock'))
    $('#recipient').onchange=e=>{recipientId=e.target.value;composeWindow()}
    $('[data-a="seal"]').disabled=!attachment||!recipientId
}
const packetFile=e=>'信封-'+e.id.slice(0,12)+'.jyf'
const ackFile=e=>'回执-'+e.id.slice(0,12)+'.jyr'
function detail(hash,message=''){
    const e=rowFor(hash)
    const c=cardFor(e.peer)
    const received=e.flow==='in',finished=!!e.ack
    const notice=message || (finished?(received?'本机已签发回执，请把 .jyr 带回给发件人。':'对方签名和回执均与这份信封匹配。'):
        received?'请确认文件信息，保存原件后再决定是否签收。':'把 .jyf 交给对方，收到 .jyr 后再导入核对。')
    let actions
    if(e.purged)actions=primary('chooseWire','重新导入原信封','up')
    else if(received)actions=btn('get','保存原件','down','button',hash)+(finished?primary('getAck','导出签收回执','receipt',hash):primary('accept','确认签收','seal',hash))
    else actions=(finished?btn('getAck','导出回执','receipt','button',hash):btn('match','核对指定回执','receipt','button',hash))+primary('export','导出信封','down',hash)
    if(e.purged && finished)actions=btn('getAck','导出回执','receipt','button',hash)+actions
    const timeline=[
        [true,e.recovered?'已导入本人的原信封':received?'已验签并核对原件':'已密封并签名',time(e.time)],
        [finished,finished?(received?'已签发回执':'已核验对方回执'):(received?'待本人确认签收':'等待对方回执'),finished?time(e.ackAt):'']
    ]
    modal('交接详情',
        `<div class="detailHead">${boxFile(e.name,size(e.size))}${statusTag(e)}</div>
        ${smallNote(e.purged?'本机仅保留记录。重新导入同一份信封即可恢复副本。':esc(notice),e.purged?'help':received||finished?'seal':'usb',e.purged?'amber':received||finished?'green':'blue')}
        <dl><dt>${received?'发件人':'收件人'}</dt><dd>${esc(c.label)}　<code>${brief(c.id)}</code></dd>
        <dt>本机身份</dt><dd>${esc(session.actor.name)}</dd>
        <dt>信封文件</dt><dd>${packetFile(e)}</dd>
        <dt>信封大小</dt><dd>${size(e.bytes)}</dd>
        ${finished?`<dt>签收回执</dt><dd>${ackFile(e)}</dd>`:''}</dl>
        <h3>交接进度</h3><ul class="timeline">${timeline.map(([ok,title,at])=>`<li class="${ok?'complete':''}">${ic(ok?'done':'clock')}<span>${title}</span><small>${at}</small></li>`).join('')}</ul>
        ${!e.purged?`<div class="inline">${link('reaudit','重新验签','seal',hash)}${e.plainHash?link('compare','比对本地文件','file',hash):''}</div>`:''}
        <details><summary>查看完整编号与校验信息</summary>${finger(e.id,'交接编号')+finger(c.id,'对方名片指纹')+finger(e.hash,'完整信封 SHA-256')+
        (e.plainHash?finger(e.plainHash,'原文件 SHA-256'):'')+(finished?finger(e.receiptHash,'回执文件 SHA-256'):'')}</details>
        <div class="inline">${link('report','导出交接记录','down',hash)}${received&&!e.purged?link('export','导出信封','mail',hash):''}
        ${!e.purged && finished?btn('purge','移除信封副本','','link quiet',hash):''}</div>
        <small>时间取自本机。签收不能证明对方已阅读文件或认可其内容。</small>`,actions,true)
}
function refusal(id){
    const r=session.book.refusals.find(i=>i.id===id)
    const known=r.link?rowFor(r.link):null
    const outcome=r.code==='signature'?'验签未通过，未解密，未签收。':r.type==='签收回执'?'未改变原交接的核验状态。':'没有新增文件或签收记录。'
    const paired=known && r.type==='签收回执'?'核对目标　'+packetFile(known):''
    modal('未接收该文件',
        smallNote(`<strong>${rejectedReasons[r.code]}</strong><p>${esc(r.reason)}</p>`,'block','red')+
        boxFile(r.file,size(r.bytes)+'　'+time(r.time),'file')+`<p>${paired?paired+'<br>':''}${outcome}</p>`+
        (r.hash?finger(r.hash,'本次导入文件 SHA-256'):'')+`<small>已保存到本机「拒收记录」，未保存本次被拒文件的内容。</small>`,
        btn('refusalReport','导出记录','down','button',id)+(known?primary('detail','查看原记录','detail',known.hash):
        r.code==='unknown'?primary('addContact','核对名片','card'):primary('close','知道了')))
}
function downloadText(name,text){
    save(name,utf('\uFEFF'+text.join('\r\n')+'\r\n'))
}
function exportEntry(e){
    const c=cardFor(e.peer)
    downloadText('交接记录-'+brief(e.id)+'.txt',[
        '缄印　离线交接记录','本机摘要，不代替签名信封或回执。','',
        '本机身份　'+session.actor.name,'本机指纹　'+session.record.id,
        '对方姓名　'+c.label,'对方指纹　'+e.peer,
        '方向　'+(e.flow==='in'?'收件':'发件'),'文件　'+e.name,'原件 SHA-256　'+(e.plainHash||'未保留'),
        '交接编号　'+e.id,'信封 SHA-256　'+e.hash,'状态　'+pages[status(e)],
        '本机登记　'+time(e.time),'回执 SHA-256　'+(e.receiptHash||'无'),
        '本机签发或核验时间　'+(e.ackAt?time(e.ackAt):'无')
    ])
}
function exportRefusal(only){
    const rows=session.book.refusals.filter(r=>!only||r.id===only)
    requireValid(rows.length,'log','暂无拒收记录。')
    downloadText('拒收记录-'+brief(session.record.id)+'.txt',['缄印　本机拒收记录','仅供本机排查，时间取自本机。','本机指纹　'+session.record.id,
        ...rows.flatMap(r=>['',time(r.time)+'　'+r.type+'　'+rejectedReasons[r.code],r.file.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_')+'　'+r.bytes+' 字节',
            'SHA-256　'+(r.hash||'文件超限，未计算'),r.reason])])
}


async function execute(fn){
    if(busy)return
    busy=true
    document.body.classList.add('busy')
    const waiting=setTimeout(()=>{
        const where=box.open?box:document.body
        where.append($('#working'))
        $('#working').textContent='正在处理，请稍候…'
    },350)
    try {
        await fn()
    } catch(e) {
        if(e.code==='stale')await lock(e.message)
        else if(e instanceof Rejected)issue(e.message)
        else if(e.name==='QuotaExceededError')issue('本机存储空间不足。请先保存备份并释放空间。')
        else if(e.name==='NotReadableError'||e.name==='NotFoundError')issue('无法读取文件。请检查 U 盘连接，重新选择文件。')
        else issue('操作未完成。请检查文件是否完整、本机空间是否充足，并允许浏览器使用本地存储。')
    } finally {
        clearTimeout(waiting)
        const work=$('#working')
        if(work){work.textContent='';document.body.append(work)}
        document.body.classList.remove('busy')
        lastUse=now()
        busy=false
    }
}
function passwordForm(){
    modal('修改解锁口令',input('old','当前口令','',true)+input('next','新口令','至少 12 个字符',true)+input('repeat','确认新口令','再次输入新口令',true)+
        smallNote('原备份仍可用旧口令恢复。修改后请妥善保存新备份。','key','amber'),btn('close','取消')+primary('changePwd','保存新口令'))
}
async function picked(file,{type,v}){
    if(!file)return
    if(type==='pickBackup' && !session && screen==='restore'){
        fileToRestore=file
        renderLogin()
        $('#pass').focus()
        return
    }
    if(!session)return
    if(type==='pickFile'){
        checkFile(file.name,file.size)
        attachment=file
        composeWindow()
        return
    }
    if(type==='compare'){
        const e=rowFor(v)
        requireValid(file.size<=MAX,'size','本地文件超过 32 MiB，无法比对。')
        const hash=hex(await digest(new Uint8Array(await file.arrayBuffer())))
        const ok=hash===e.plainHash
        modal('比对本地文件',smallNote(ok?'文件摘要一致。':'摘要不一致，请检查文件是否被修改或选错。',ok?'done':'block',ok?'green':'red')+
            boxFile(file.name,size(file.size))+finger(hash,'所选文件 SHA-256')+finger(e.plainHash,'交接原件 SHA-256'),
            btn('compare','再选一份','folder','button',v)+primary('detail','返回交接详情','',v))
        return
    }
    const result=await inspectImport(file,type==='match'?v:'')
    render()
    if(result.contact)confirmContact(result.contact)
    if(result.refused)refusal(result.refused.id)
    if(result.row)detail(result.row.hash,result.message)
}
async function handle(a,v){
    if(a==='guide')return guide()
    if(a==='close')return dismiss()
    if(!session){
        if(a==='pickBackup')return choose(a,'.jybox,.jkey')
        if(['unlockMode','createMode','restoreMode'].includes(a)){
            fileToRestore=null
            await loadLogin({unlockMode:'unlock',createMode:'new',restoreMode:'restore'}[a],authId)
        }
        return
    }
    const e=rowFor(v)
    const id=brief(session.record.id)
    switch(a){
        case 'menu':return $('.shell').classList.toggle('expanded')
        case 'lock':return lock()
        case 'nav':return navigate(v)
        case 'dir':direction=v;currentPage=0;return render()
        case 'resetFilter':return navigate(view)
        case 'prev':currentPage--;return refreshList()
        case 'next':currentPage++;return refreshList()
        case 'myCard':return save('公钥名片-'+id+'.jpub',session.actor.card)
        case 'backupKey':return save('私人身份备份-'+id+'.jkey',session.record.protectedKey)
        case 'archive':return save('私人工作区备份-'+id+'.jybox',await archive())
        case 'password':return passwordForm()
        case 'changePwd':{
            const pwd=$('#next').value
            requireValid(pwd.trim().length>=12 && $('#repeat').value===pwd,'pass','请确认两次输入相同，且新口令至少 12 个字符。')
            requireValid(pwd!==$('#old').value,'pass','请使用与当前口令不同的新口令。')
            await changePass($('#old').value,pwd)
            dismiss()
            return toast('口令已更新，请重新保存备份。')
        }
        case 'import':return importWindow()
        case 'chooseWire':return choose(a,'.jyf,.jyr')
        case 'addContact':return choose(a,'.jpub')
        case 'contact':return contactDetail(v)
        case 'trust':
            requireValid($('#verified').checked,'trust','请先核对完整指纹。')
            await trust(pendingCard)
            navigate('people')
            return toast('已保存核对过的公钥名片。')
        case 'pause':return ask('停用这张名片？','将暂停与「'+esc(cardFor(v).label)+'」的新交接和回执核验。历史记录保留。','pauseYes','确认停用',v)
        case 'pauseYes':
            await commit(b=>{b.contacts.find(c=>c.id===v).paused=true})
            return navigate('people')
        case 'resume':return confirmContact(session.contacts.get(v))
        case 'new':
        case 'writeTo':recipientId=v||'';attachment=null;return composeWindow()
        case 'pickFile':return choose(a)
        case 'seal':{
            const row=await compose(recipientId,attachment)
            navigate('all')
            return detail(row.hash,'已保存在本机。请导出信封，再把下载的 .jyf 复制到 U 盘。')
        }
        case 'detail':return detail(v)
        case 'export':return save(packetFile(e),await loadMail(v))
        case 'get':{
            const out=await openStored(e)
            try {save(out.name,out.file)}
            finally {out.file.fill(0);out.challenge.fill(0)}
            return
        }
        case 'accept':return ask('确认签收这份文件？','你将用本机身份为「'+esc(e.name)+'」签发回执。请先保存并核对原件。签发后无法撤销，可重复导出同一份回执。','acceptYes','签发回执',v)
        case 'acceptYes':
            await issueReceipt(v)
            render()
            return detail(v,'签收已记录。请导出签收回执，把 .jyr 文件带回发件人电脑。')
        case 'getAck':return save(ackFile(e),from64(e.ack))
        case 'match':return choose(a,'.jyr',v)
        case 'reaudit':
            await auditEntry(e)
            return detail(v,e.ack?'已重新核验，信封和回执均有效。':'已重新核验，信封签名有效。')
        case 'compare':return choose(a,'',v)
        case 'report':return exportEntry(e)
        case 'purge':return ask('移除本机信封副本？','将移除「'+esc(e.name)+'」的本机密文。请确认另有 .jyf 备份，之后必须重新导入相同信封才能恢复。交接记录和回执会保留。','purgeYes','移除副本',v)
        case 'purgeYes':
            requireValid(!!e.ack,'pending','请先完成交接。')
            await commit(b=>{b.entries.find(r=>r.hash===v).purged=true},[],[v])
            render()
            return detail(v)
        case 'refusal':return refusal(v)
        case 'logReport':return exportRefusal()
        case 'refusalReport':return exportRefusal(v)
    }
}
document.addEventListener('click',e=>{
    const el=e.target.closest('[data-a]')
    if(el)execute(()=>handle(el.dataset.a,el.dataset.v))
})
picker.onchange=()=>{
    const file=picker.files[0],job=pickerJob
    picker.value=''
    pickerJob=null
    if(job && file)execute(()=>picked(file,job))
}
box.oncancel=e=>{e.preventDefault();if(!busy)dismiss()}
document.addEventListener('dragover',e=>{
    e.preventDefault()
    if(session && !busy)document.querySelector('.dropbox')?.classList.add('hover')
})
document.addEventListener('dragleave',e=>{
    if(!e.relatedTarget)document.querySelector('.dropbox')?.classList.remove('hover')
})
document.addEventListener('drop',e=>{
    e.preventDefault()
    document.querySelector('.dropbox')?.classList.remove('hover')
    if(!session || busy || (box.open && !$('#dropin') && !$('#dropout')))return
    const files=e.dataTransfer.files
    if(files.length!==1)return issue('请每次拖入一个文件。')
    execute(()=>picked(files[0],{type:$('#dropout')?'pickFile':'chooseWire'}))
})
function checkIdle(){
    if(!busy && session && now()-lastUse>=600000){
        execute(()=>lock('工作区因长时间无操作已锁定。'))
        return true
    }
    return false
}
for(const event of ['pointerdown','keydown','wheel','drop']){
    document.addEventListener(event,e=>{
        if(checkIdle()){e.preventDefault();e.stopImmediatePropagation()}
        else lastUse=now()
    },true)
}
setInterval(checkIdle,5000)
document.addEventListener('visibilitychange',checkIdle)
window.addEventListener('pagehide',()=>{
    if(session){
        session.keys.key.fill(0)
        session=null
    }
    dismiss()
    main.innerHTML=''
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
async function init(){
    try{
        await startCore()
        await startStorage()
        await loadLogin()
    }catch(e){
        main.innerHTML=`<section class="starting"><h2>无法打开工作区</h2><p>请用新版 Edge 或 Chrome 打开完整的本地 HTML 文件，允许使用本机存储。请勿清除原有数据。</p><small>${esc(e.message)}</small></section>`
    }
}
init()
