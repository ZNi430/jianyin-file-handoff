import argparse
import json
import platform
import secrets
from tempfile import TemporaryDirectory
from base64 import b64decode
from datetime import datetime
from hashlib import sha256, pbkdf2_hmac
from hmac import digest as hmac_digest, compare_digest
from importlib.metadata import version
from pathlib import Path
from time import perf_counter

from cryptography.hazmat.primitives import hashes, serialization as ser
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / '缄印.html'
MIB = 1048576
S = hashes.SHA256()
PSS = padding.PSS(mgf=padding.MGF1(S), salt_length=32)
NAME = '交接清单-数据📝.bin'
errors = []
network = []
total = 0

def check(ok, label):
    global total
    if not ok:
        raise AssertionError(label)
    total += 1
    print(f'[{total:02d}] 通过  {label}', flush=True)

def sha(data):
    return sha256(data).digest()

def reference(key, nonce, data):
    op = Cipher(algorithms.SM4(key), modes.CTR(nonce + bytes(4))).encryptor()
    return op.update(data) + op.finalize()

def unwrap(backup, pwd, card):
    data, mac = backup[:-32], backup[-32:]
    material = pbkdf2_hmac('sha256',pwd.encode(),data[4:20],600000,48)
    if data[:4]!=b'JYK1' or not compare_digest(hmac_digest(material[16:],data,'sha256'),mac):
        raise ValueError('备份校验失败')
    saved, dec, sign = json.loads(reference(material[:16],data[20:32],data[32:]))
    if b64decode(saved)!=card:
        raise ValueError('名片不一致')
    return tuple(ser.load_der_private_key(b64decode(k),None) for k in (dec,sign))

def independent(packet, ack, card_a, card_b, private_b, original):
    _,_,_,raw_pub = json.loads(card_a)
    pub = ser.load_der_public_key(b64decode(raw_pub))
    pub.verify(packet[-256:],packet[:-256],PSS,S)
    check(packet[:4]==b'JYF1' and packet[20:84]==sha(card_a)+sha(card_b),'Python 独立验证发件签名、版本和双方完整指纹')
    oaep = padding.OAEP(mgf=padding.MGF1(S), algorithm=S, label=packet[:128])
    key = private_b[0].decrypt(packet[128:384],oaep)
    raw = reference(key,packet[84:96],packet[384:-256])
    n = raw[0]
    check(len(key)==16 and raw[1:n+1].decode()==NAME and raw[n+65:]==original and
          raw[n+1:n+33]==sha(original),'Python 以 RSA-OAEP 和独立 SM4-CTR 实现还原浏览器信封，核对文件名、内容及摘要')
    v = ser.load_der_public_key(b64decode(json.loads(card_b)[3]))
    v.verify(ack[68:],ack[:68],PSS,S)
    check(len(ack)==324 and ack[:68]==b'JYR1'+sha(packet)+raw[n+33:n+65] and
          sha(ack[36:68])==packet[96:128],'Python 独立核对收件签名、信封摘要和挑战值')
    return b'JYR1'+sha(packet)+ack[36:68]+private_b[1].sign(ack[:68],PSS,S)

def packet_from_python(a, b, sign, original):
    fname = NAME.encode()
    data,nonce,key,challenge = original,secrets.token_bytes(12),secrets.token_bytes(16),secrets.token_bytes(32)
    header = b'JYF1'+secrets.token_bytes(16)+sha(a)+sha(b)+nonce+sha(challenge)
    oaep = padding.OAEP(mgf=padding.MGF1(S),algorithm=S,label=header)
    recipient = ser.load_der_public_key(b64decode(json.loads(b)[2]))
    raw = bytes([len(fname)])+fname+sha(data)+challenge+data
    wire = header+recipient.encrypt(key,oaep)+reference(key,nonce,raw)
    return wire+sign.sign(wire,PSS,S)



def wait(p):
    p.locator('body:not(.busy)').wait_for(state='attached',timeout=60000)

def tap(p, action, value=None):
    wait(p)
    sel=f'[data-a="{action}"]'+(f'[data-v="{value}"]' if value is not None else '')
    root=p.locator('dialog[open]') if p.locator('dialog[open]').count() else p
    root.locator(sel).first.click()
    wait(p)

def take(p, action, directory):
    with p.expect_download(timeout=60000) as future:
        tap(p,action)
    download=future.value
    out=directory/download.suggested_filename
    download.save_as(out)
    return out

def pick(p, action, f):
    with p.expect_file_chooser() as future:
        tap(p,action)
    future.value.set_files(f)
    wait(p)

def wire(p,f):
    tap(p,'import')
    pick(p,'chooseWire',f)

def text(p,selector='dialog'):
    return p.locator(selector).inner_text()

def shot(p,name):
    if args.shots:
        args.shots.mkdir(parents=True,exist_ok=True)
        p.screenshot(path=args.shots/(name+'.png'))

def boot(ctx,location):
    p=ctx.pages[0] if ctx.pages and ctx.pages[0].url=='about:blank' else ctx.new_page()
    p.set_default_timeout(12000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('request',lambda r: network.append(r.url.split(':')[0]) if r.url.startswith(('http:','https:')) else None)
    p.goto(location.as_uri())
    p.wait_for_selector('#enter')
    return p

def device(pw,path,edge=False):
    path.mkdir(exist_ok=True)
    app=path/'缄印.html'
    app.write_bytes(HTML.read_bytes())
    ctx=pw.chromium.launch_persistent_context(user_data_dir=path/'profile',downloads_path=path/'downloads',
        channel='msedge' if edge else None, headless=True,offline=True, accept_downloads=True,timeout=30000,
        viewport={'width':1366,'height':768},args=['--disable-background-networking','--no-first-run'])
    return boot(ctx,app)

def create(p,name,pwd,dest,private):
    p.fill('#personName',name)
    p.fill('#pass',pwd)
    p.fill('#confirmPass',pwd)
    p.click('#enter')
    wait(p)
    p.wait_for_selector('dialog[open]')
    key=take(p,'backupKey',private)
    card=take(p,'myCard',dest)
    if name=='周晓晴':shot(p,'welcome')
    tap(p,'close')
    return key,card

def unlock(p,pwd):
    p.fill('#pass',pwd)
    p.click('#enter')
    wait(p)
    p.wait_for_selector('#rail')

def verify_contact(p,card):
    pick(p,'addContact',card)
    finger=text(p,'dialog code').replace(' ','').lower()
    check(finger==sha(card.read_bytes()).hex() and p.locator('[data-a="trust"]').is_disabled(),
          '完整指纹与对方导出的名片逐字节对应，核对前不能添加')
    p.check('#verified')
    tap(p,'trust')
    shot(p,'contacts')
    tap(p,'nav','all')

def send(p,file,exchange):
    tap(p,'new')
    pick(p,'pickFile',file)
    tap(p,'seal')
    result=take(p,'export',exchange)
    tap(p,'close')
    return result

def sign(p,exchange):
    tap(p,'accept')
    tap(p,'acceptYes')
    return take(p,'getAck',exchange)

def restore_file(p,f,pwd):
    if not p.locator('[data-a="pickBackup"]').count():
        tap(p,'restoreMode')
    pick(p,'pickBackup',f)
    p.fill('#pass',pwd)
    p.click('#enter')
    wait(p)

def altered(f,dest,pos):
    path=dest/('复本-'+f.name)
    raw=bytearray(f.read_bytes())
    raw[pos]^=1
    path.write_bytes(raw)
    return path

def deny(p,file,label,detail):
    wire(p,file)
    check(label in text(p,'.dialogBody') and not p.locator('dialog [data-a="get"]').count(),detail)
    tap(p,'close')

def run(pw,base):
    adir,bdir,cdir,exchange=[base/i for i in ('甲','乙','独立恢复','交换目录')]
    exchange.mkdir()
    a=device(pw,adir)
    b=device(pw,bdir,args.edge)
    print('甲机',a.context.browser.version,'乙机',b.context.browser.version)
    check(not a.evaluate('navigator.onLine') and not b.evaluate('navigator.onLine') and
          a.url!=b.url and a.evaluate('vector()') and b.evaluate('vector()'),
          '两个独立浏览器进程各自打开 HTML 副本，原 SM4 加解密标准向量一致')
    ap,bp=secrets.token_hex(16),secrets.token_hex(16)
    keya,ca=create(a,'周晓晴',ap,exchange,adir)
    keyb,cb=create(b,'林清远',bp,exchange,bdir)
    check(ca.read_bytes()!=cb.read_bytes() and set(exchange.iterdir())=={ca,cb} and
          all(len(json.loads(x.read_bytes()))==4 for x in [ca,cb]),'两端各自生成身份，仅复制公钥名片到交换目录')
    ka,kb=unwrap(keya.read_bytes(),ap,ca.read_bytes()),unwrap(keyb.read_bytes(),bp,cb.read_bytes())
    verify_contact(a,cb)
    file=adir/NAME
    original=secrets.token_bytes(MIB+17)
    file.write_bytes(original)
    f1=send(a,file,exchange)
    f2=send(a,file,exchange)
    check(f1!=f2 and f1.read_bytes()!=f2.read_bytes() and NAME.encode() not in f1.read_bytes() and
          original[:100] not in f1.read_bytes(),'同一文件独立密封两次，信封与编号不同，未出现明文文件名或首段内容')
    deny(b,f1,'发件人未确认','乙机未核对发件人名片前拒收')
    verify_contact(b,ca)
    deny(b,altered(f1,exchange,390),'发件签名无效','副本内容变化被验签拦截，未提供保存原件入口')
    tap(b,'nav','refused')
    shot(b,'rejected')
    check(b.locator('tbody tr').count()==2,'两次拒收有独立记录')
    log=take(b,'logReport',bdir)
    check('发件签名无效' in log.read_text(encoding='utf-8-sig'),'可导出真实拒收原因')
    tap(b,'nav','all')
    wire(b,f1)
    check(NAME in text(b) and '待我签收' in text(b) and not b.locator('[data-a="getAck"]').count(),
        '信封验签后仅为待签收，未自动签收')
    shot(b,'detail')
    recovered=take(b,'get',bdir)
    shot(b,'after-download')
    check(recovered.name==NAME and recovered.read_bytes()==original,'真实下载还原中文及表情文件名、跨 1 MiB 边界的二进制原件')
    pick(b,'compare',recovered)
    check('文件摘要一致' in text(b),'收到的文件与交接摘要一致')
    pick(b,'compare',altered(recovered,bdir,4))
    check('摘要不一致' in text(b),'本地另一个文件不能通过原件比对')
    tap(b,'close')
    b.context.close()
    b=device(pw,bdir,args.edge)
    unlock(b,bp)
    tap(b,'nav','inbox')
    check(NAME in text(b,'#list'),'乙机进程重启后可解锁并继续签收')
    tap(b,'detail')
    ack=sign(b,exchange)
    shot(b,'signed')
    ack2=take(b,'getAck',bdir)
    check(ack.suffix=='.jyr' and ack.read_bytes()==ack2.read_bytes(),'回执丢失时重新导出同一份回执')
    alt=independent(f1.read_bytes(),ack.read_bytes(),ca.read_bytes(),cb.read_bytes(),kb,original)
    tap(b,'close')
    deny(b,f1,'重复导入','乙机已签收的信封重复递交时拒收')
    a.context.close()
    a=device(pw,adir)
    unlock(a,ap)
    check(a.locator('tbody tr').count()==2,'甲机进程重启后保留两份同名文件的独立发件记录')
    tap(a,'detail',sha(f2.read_bytes()).hex())
    pick(a,'match',ack)
    check('回执不匹配' in text(a),'签名正确但属于另一信封的回执不能混用')
    shot(a,'mismatch')
    tap(a,'close')
    deny(a,altered(ack,exchange,-1),'回执签名无效','损坏的回执无法改变发件状态')
    check(text(a,'#list').count('等待回执')==2,'两份发件在异常回执后仍等待核验')
    renamed=exchange/'随意改名.jyr'
    renamed.write_bytes(ack.read_bytes())
    wire(a,renamed)
    check('已完成' in text(a) and f1.name in text(a),'甲机按回执内的完整摘要自动定位原信封，文件改名后仍正确核验')
    shot(a,'done')
    tap(a,'reaudit')
    check('信封和回执均有效' in text(a),'重新验签覆盖信封和回执')
    report=take(a,'report',adir).read_text(encoding='utf-8-sig')
    check(sha(ack.read_bytes()).hex() in report and sha(f1.read_bytes()).hex() in report,'交接记录可导出并对应两份真实文件')
    tap(a,'close')
    shot(a,'list')
    deny(a,ack,'重复导入','相同回执再次导入时保留原状态')
    check(text(a,'#list').count('等待回执')==1 and text(a,'#list').count('已完成')==1,'另一封同名发件保持未完成')
    a.set_viewport_size({'width':390,'height':844})
    shot(a,'mobile')
    check(a.evaluate('document.documentElement.scrollWidth<=innerWidth'),'窄屏记录列表无水平溢出')
    a.set_viewport_size({'width':1366,'height':768})
    tap(a,'nav','settings')
    backup=take(a,'archive',adir)
    check(NAME.encode() not in backup.read_bytes() and original[:100] not in backup.read_bytes(),
        '工作区备份未出现原件名称或首段明文')
    c=device(pw,cdir)
    restore_file(c,altered(backup,cdir,-2),ap)
    check('校验失败' in text(c,'.form') and c.evaluate("async()=>!(await readStore('accounts')).length"),
          '损坏的工作区备份被拒绝，无残留身份')
    restore_file(c,backup,ap)
    check(c.locator('tbody tr').count()==2 and text(c,'#list').count('已完成')==1,'新配置恢复完整工作区和签收状态')
    tap(c,'detail',sha(f1.read_bytes()).hex())
    tap(c,'reaudit')
    check(take(c,'export',cdir).read_bytes()==f1.read_bytes() and take(c,'getAck',cdir).read_bytes()==ack.read_bytes(),
          '恢复后信封和回执可再验签及逐字节重导出')
    tap(c,'purge')
    tap(c,'purgeYes')
    tap(c,'close')
    wire(c,f1)
    check('已补回' in text(c) and '已完成' in text(c),'移除已完成的本机副本后，同一信封可以补回且不会重新签收')
    tap(c,'close')
    tap(c,'lock')
    restore_file(c,backup,ap)
    check('不能用备份覆盖' in text(c,'.form'),'已有身份不会被备份无声覆盖')
    c.context.close()
    return more(pw,base,a,b,ap,bp,exchange,adir,bdir,ca,cb,keya,ka,f1,f2,alt)


def more(pw,base,a,b,ap,bp,exchange,adir,bdir,ca,cb,keya,ka,f1,f2,alt):
    d=device(pw,base/'其他')
    create(d,'其他收件人',secrets.token_hex(16),base/'其他',base/'其他')
    deny(d,f1,'收发身份不符','与交接无关的第三方身份不能接收')
    tap(d,'lock')
    restore_file(d,keya,ap)
    check(d.locator('#list tr').count()==0 and '周晓晴' in text(d,'.profile'),'仅用身份备份恢复时不带入其他记录')
    verify_contact(d,cb)
    ref=exchange/'独立实现.jyr'
    ref.write_bytes(alt)
    deny(d,ref,'未找到原信封','仅恢复身份后缺少原信封时不接受孤立回执')
    wire(d,f1)
    tap(d,'close')
    wire(d,ref)
    check('已完成' in text(d),'补导本人的发件信封后可验证独立实现生成的回执')
    d.context.close()
    tap(b,'nav','people')
    tap(b,'contact')
    tap(b,'pause')
    tap(b,'pauseYes')
    tap(b,'nav','all')
    deny(b,f2,'联系人已停用','停用联系人后暂停新交接')
    tap(b,'nav','people')
    tap(b,'contact')
    tap(b,'resume')
    b.check('#verified')
    tap(b,'trust')
    tap(b,'nav','all')
    msg=exchange/'独立实现.jyf'
    msg.write_bytes(packet_from_python(ca.read_bytes(),cb.read_bytes(),ka[1],b''))
    wire(b,msg)
    check(take(b,'get',bdir).read_bytes()==b'','重新核对联系人后可接收 Python 独立生成的空文件信封')
    tap(b,'close')
    tap(a,'password')
    new_pass=secrets.token_hex(16)
    a.fill('#old',ap)
    a.fill('#next',new_pass)
    a.fill('#repeat',new_pass)
    tap(a,'changePwd')
    tap(a,'lock')
    a.fill('#pass',ap)
    a.click('#enter')
    wait(a)
    check('口令不正确' in text(a,'.form'),'修改口令后旧口令无法再解锁当前工作区')
    unlock(a,new_pass)
    check(a.locator('tbody tr').count()==2,'新口令可打开原有工作区')
    second=boot(a.context,adir/'缄印.html')
    unlock(second,new_pass)
    f=adir/'一页纪要.txt'
    f.write_text('书面交接材料',encoding='utf-8')
    send(a,f,exchange)
    tap(second,'new')
    pick(second,'pickFile',f)
    tap(second,'seal')
    check('另一个窗口' in text(second,'#notice') and second.locator('#loginId').count()==1,'旧窗口写入冲突时自动锁定，避免覆盖新记录')
    second.close()
    a.fill('#query','一页纪要')
    check(a.locator('tbody tr').count()==1,'收发记录支持按文件名检索')
    a.fill('#query','')
    if not args.quick:
        big=bdir/'上限.bin'
        big.write_bytes(secrets.token_bytes(MIB*32))
        start=perf_counter()
        large=send(b,big,exchange)
        wire(a,large)
        full=take(a,'get',adir)
        check(sha(full.read_bytes())==sha(big.read_bytes()),'反向交接 32 MiB 原件并逐字节核对摘要')
        print('32 MiB 密封、导出、导入、另存及比对耗时 %.2f 秒' % (perf_counter()-start))
        tap(a,'close')
        with big.open('ab') as fp:fp.write(b'1')
        tap(b,'new')
        pick(b,'pickFile',big)
        check('不超过 32 MiB' in text(b,'.problem') and b.locator('[data-a=seal]').is_disabled(),'超限 1 字节的原件在密封前被阻止')
        tap(b,'close')
    a.evaluate('lastUse=Date.now()-601000;checkIdle()')
    wait(a)
    check(a.locator('#loginId').count() and not a.locator('#rail').count(),'模拟超出闲置阈值后界面回到锁定状态')
    a.context.close()
    b.context.close()
    check(not errors and not network,'所有页面未出现脚本异常，未请求 HTTP 或 HTTPS 资源')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--shots',type=Path)
    parser.add_argument('--edge',action='store_true')
    parser.add_argument('--quick',action='store_true')
    args=parser.parse_args()
    print('缄印工作台  文件交接验收',datetime.now().isoformat(timespec='seconds'))
    print('测试在同一台电脑上运行，两个浏览器进程使用独立用户目录，通过交换目录传递实际文件。')
    print('程序 SHA-256',sha(HTML.read_bytes()).hex())
    print('系统',platform.platform(),'Python',platform.python_version(),'Playwright',version('playwright'),'cryptography',version('cryptography'))
    print('浏览器组合','Chromium + Microsoft Edge' if args.edge else 'Chromium + Chromium')
    if args.shots:args.shots.mkdir(exist_ok=True,parents=True)
    try:
        with TemporaryDirectory(dir=args.shots or ROOT/'验收') as folder, sync_playwright() as pw:
            run(pw,Path(folder))
    finally:
        if errors or network:print('异常',errors,'网络请求',network)
    print('通过',total,'项')
