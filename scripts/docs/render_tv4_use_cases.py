"""Render the same explicit UML geometry to editable SVG, draw.io and PNG."""
from pathlib import Path
import math
import xml.etree.ElementTree as E
from PIL import Image, ImageDraw, ImageFont
from matplotlib.font_manager import findfont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'docs/ba/diagrams'
OUT.mkdir(parents=True, exist_ok=True)
FONT = findfont('DejaVu Sans')
INK = '#253449'
BLUE = '#315fa1'
pages = []

class Page:
    def __init__(self, slug, title, subtitle, height=1180):
        self.slug, self.title, self.height = slug, title, height
        self.items, self.ids = [], set()
        self.text(800, 52, [title], 32, '#183b66')
        self.text(800, 99, [subtitle], 19)
        self.rect('boundary', 340, 145, 920, height-365, '', '#fbfcff')
        self.text(800, 177, ['Red River BargeLink'], 22, BLUE)
        pages.append(self)

    def text(self, x, y, lines, size=21, color=INK):
        self.items.append(('text', x, y, lines, size, color))

    def rect(self, id, x,y,w,h,label='',fill='#ffffff'):
        self.ids.add(id)
        self.items.append(('rect',id,x,y,w,h,label,fill))

    def uc(self, id,x,y,w,h,lines):
        self.ids.add(id)
        self.items.append(('uc',id,x,y,w,h,lines))
        self.text(x+w/2,y+h/2-(len(lines)-1)*15,lines,23)

    def actor(self,id,x,y,lines):
        self.ids.add(id)
        self.items.append(('actor',id,x,y,lines))
        self.text(x,y+126,lines,21)

    def edge(self,id,source,target,points,kind='association',label=None,lpos=None):
        assert source in self.ids and target in self.ids
        points=list(points)
        for node_id, index in [(source,0),(target,-1)]:
            node=next((n for n in self.items if n[0]=='uc' and n[1]==node_id),None)
            if node:
                _,_,x,y,w,h,_=node
                cx,cy=x+w/2,y+h/2
                dx,dy=points[index][0]-cx,points[index][1]-cy
                scale=math.sqrt((dx/(w/2))**2+(dy/(h/2))**2)
                points[index]=(cx+dx/scale,cy+dy/scale)
        self.items.append(('edge',id,source,target,points,kind))
        if label:
            self.text(*lpos,[label],22,BLUE)

    def foot(self,lines):
        self.text(800,self.height-165,lines,19)

p=Page('use-cases-p0','Use Case tổng quan — P0','Trang 1/4 • UC-01…UC-06 • F1–F7')
names=[['UC-01 · Quản lý danh mục','F1'],['UC-02 · Nhập lô hàng tuần','F2 · Form / Excel'],['UC-03 · Số hóa và xác nhận EIR','F3'],['UC-04 · Tính hòa vốn xe tải – sà lan','F4'],['UC-05 · Lập kế hoạch phân bổ tuần','F5'],['UC-06 · Xem kết quả và so sánh','F6 + F7']]
p.actor('forwarder',150,480,['Điều phối viên','forwarder'])
p.actor('admin',1450,185,['Quản trị viên','(Admin)'])
p.actor('manager',1450,810,['Cán bộ quản lý','(Management Staff)'])
for i,lines in enumerate(names):
    cy=250+i*125
    p.uc(f'uc{i+1}',440,cy-45,720,90,lines)
    p.edge(f'a{i}', 'forwarder',f'uc{i+1}',[(185,530),(440,cy)])
p.edge('admin1','admin','uc1',[(1415,235),(1160,250)])
p.edge('manager6','manager','uc6',[(1415,860),(1160,875)])
p.foot(['Nét liền không mũi tên: actor tham gia Use Case; không biểu thị thứ tự xử lý.', 'Quyền chi tiết của Admin / Cán bộ quản lý còn chờ xác nhận phạm vi MVP.', 'ICD/sà lan chưa có UC được chốt; OCR và Optimizer là thành phần nội bộ.'])

p=Page('use-cases-p1','Use Case tổng quan — P1','Trang 2/4 • UC-07…UC-11 • F8, F9, F11–F13')
p.actor('forwarder',150,460,['Điều phối viên','forwarder'])
p.actor('manager',1450,650,['Cán bộ quản lý','(Management Staff)'])
names=[['UC-07 · Khóa lô và chạy lại kế hoạch','F8'],['UC-08 · Phân bổ chi phí sà lan theo TEU','F9'],['UC-09 · Phân tích kịch bản what-if','F12'],['UC-10 · Xem dashboard CO₂e','F11'],['UC-11 · Xuất kế hoạch / báo cáo','F13']]
for i,lines in enumerate(names):
    cy=270+i*145
    p.uc(f'uc{i+7}',440,cy-48,720,96,lines)
    p.edge(f'a{i}','forwarder',f'uc{i+7}',[(185,510),(440,cy)])
    if i>=2:
        p.edge(f'm{i}','manager',f'uc{i+7}',[(1415,700),(1160,cy)])
p.foot(['F10 có 5 FR và TC018 nhưng chưa có UC được chốt; không tự tạo UC-12.', 'F14: Optional, chưa chốt quyền; F15: ngoài phạm vi. P1 chỉ làm sau khi P0 đạt.', 'Điều kiện “đã có kế hoạch” là tiền điều kiện, không tự tạo quan hệ include / extend.'])

p=Page('use-cases-eir','UC-03 — Phân rã hành vi EIR','Trang 3/4 • include bắt buộc; extend có điều kiện',1320)
# Wider system boundary for the detail view; actors remain outside.
p.items=[item for item in p.items if not(item[0]=='rect' and item[1]=='boundary')]
p.rect('boundary2',300,145,1220,940,'','#fbfcff')
p.actor('forwarder',130,410,['Điều phối viên','forwarder'])
p.uc('uc3',365,400,420,130,['UC-03','Số hóa và xác nhận EIR'])
p.uc('extract',965,240,480,120,['UC-03.A','Trích xuất thông tin EIR'])
p.uc('review',965,590,480,120,['UC-03.B','Rà soát & quyết định EIR'])
p.uc('edit',965,900,480,120,['UC-03.C','Sửa trường OCR'])
p.edge('actor3','forwarder','uc3',[(165,460),(365,465)])
p.edge('inc1','uc3','extract',[(765,425),(980,335)],'include','«include»',(850,335))
p.edge('inc2','uc3','review',[(765,505),(980,615)],'include','«include»',(850,585))
p.edge('ext1','edit','review',[(1205,900),(1205,710)],'extend','«extend»',(1320,805))
p.text(650,775,['Điểm mở rộng của UC-03.B:','sau khi xem, trước quyết định.','Điều kiện: người dùng cần sửa.'],20)
p.foot(['UC-03.A/B/C là phân rã của UC-03, không thêm UC cấp cao hoặc chức năng mới.', 'Quyết định có thể là xác nhận hoặc từ chối; bản pending / rejected không dùng cho F10.', 'Mũi tên extend đi từ hành vi sửa → hành vi rà soát; không đảo chiều.'])

p=Page('use-cases-planning','UC-05 — Hành vi lập kế hoạch','Trang 4/4 • include và ranh giới tiền điều kiện',1180)
p.actor('forwarder',150,310,['Điều phối viên','forwarder'])
p.uc('plan',390,300,470,140,['UC-05','Lập kế hoạch phân bổ tuần'])
p.uc('validate',970,300,250,140,['UC-05.A','Kiểm tra đầu vào','kế hoạch'])
p.edge('actor5','forwarder','plan',[(185,360),(390,370)])
p.edge('include5','plan','validate',[(860,370),(970,370)],'include','«include»',(915,325))
p.text(800,545,['UC-05 luôn kiểm tra đầu vào trước khi gửi tác vụ cho Optimizer.','Nghiệm khả thi phải qua validator độc lập R1–R7','trước khi được coi là hợp lệ.'],21)
p.text(800,675,['Không vẽ UC-05 include UC-02 / UC-03:','lô hàng / EIR có thể đã tồn tại từ phiên làm việc trước.'],21)
p.text(800,790,['Không tự vẽ UC-07 extend UC-06:','khóa và chạy lại tạo kế hoạch mới.','Cần chốt điểm mở rộng trước khi mô hình hóa extend.'],21)
p.foot(['Không có actor generalization: chưa có nguồn chứng minh các vai trò kế thừa lẫn nhau.', 'Nguồn hành vi: BA-TV4.md, phần đặc tả UC-03 và UC-05; đề nghị mô hình hóa để review.', 'Ký pháp: OMG UML 2.5.1, chương 18 — UseCases.'])

mx=E.Element('mxfile',host='app.diagrams.net',version='24.7.17')
NS='http://www.w3.org/2000/svg'
E.register_namespace('',NS)
def svg(tag,attrs=None): return E.Element('{'+NS+'}'+tag,attrs or {})
def sub(parent,tag,attrs):
    item=svg(tag,attrs);parent.append(item);return item

for p in pages:
    root=svg('svg',{'width':'1600','height':str(p.height),'viewBox':f'0 0 1600 {p.height}'})
    sub(root,'rect',{'width':'1600','height':str(p.height),'fill':'white'})
    im=Image.new('RGB',(2400,int(p.height*1.5)),'white');d=ImageDraw.Draw(im)
    diagram=E.SubElement(mx,'diagram',id=p.slug,name=p.title)
    model=E.SubElement(diagram,'mxGraphModel',page='1',pageWidth='1600',pageHeight=str(p.height),grid='1',gridSize='10')
    cells=E.SubElement(model,'root');E.SubElement(cells,'mxCell',id='0');E.SubElement(cells,'mxCell',id='1',parent='0')
    def cell(id,x,y,w,h,value,style):
        c=E.SubElement(cells,'mxCell',id=id,value=value,style=style,vertex='1',parent='1')
        E.SubElement(c,'mxGeometry',x=str(x),y=str(y),width=str(w),height=str(h),**{'as':'geometry'})
    # Draw connectors first so node fills mask the line at attachment points.
    order=sorted(enumerate(p.items),key=lambda v: 0 if v[1][0]=='rect' else 1 if v[1][0]=='edge' else 2)
    for index,item in order:
        kind=item[0]
        if kind=='rect':
            _,id,x,y,w,h,label,fill=item
            sub(root,'rect',{'x':str(x),'y':str(y),'width':str(w),'height':str(h),'fill':fill,'stroke':INK,'stroke-width':'2'})
            d.rectangle([x*1.5,y*1.5,(x+w)*1.5,(y+h)*1.5],fill=fill,outline=INK,width=3)
            cell(id,x,y,w,h,label,f'rounded=0;fillColor={fill};strokeColor={INK};verticalAlign=top;')
        elif kind=='uc':
            _,id,x,y,w,h,lines=item
            sub(root,'ellipse',{'cx':str(x+w/2),'cy':str(y+h/2),'rx':str(w/2),'ry':str(h/2),'fill':'white','stroke':BLUE,'stroke-width':'2'})
            d.ellipse([x*1.5,y*1.5,(x+w)*1.5,(y+h)*1.5],fill='white',outline=BLUE,width=3)
            cell(id,x,y,w,h,'\n'.join(lines),f'ellipse;whiteSpace=wrap;html=0;fontSize=23;fontFamily=Arial;fillColor=#ffffff;strokeColor={BLUE};')
        elif kind=='actor':
            _,id,x,y,lines=item
            sub(root,'circle',{'cx':str(x),'cy':str(y),'r':'18','fill':'white','stroke':INK,'stroke-width':'2'})
            d.ellipse([(x-18)*1.5,(y-18)*1.5,(x+18)*1.5,(y+18)*1.5],fill='white',outline=INK,width=3)
            for pts in [[(x,y+18),(x,y+75)],[(x-35,y+50),(x+35,y+50)],[(x,y+75),(x-32,y+112)],[(x,y+75),(x+32,y+112)]]:
                sub(root,'polyline',{'points':' '.join(f'{a},{b}' for a,b in pts),'fill':'none','stroke':INK,'stroke-width':'2'})
                d.line([(a*1.5,b*1.5) for a,b in pts],fill=INK,width=3)
            cell(id,x-35,y-18,70,130,'','shape=umlActor;html=0;')
        elif kind=='text':
            _,x,y,lines,size,color=item
            font=ImageFont.truetype(FONT,round(size*1.5))
            maxwidth=0
            for j,line in enumerate(lines):
                width=d.textlength(line,font=font)/1.5;maxwidth=max(maxwidth,width)
                assert x-width/2>=15 and x+width/2<=1585,(p.slug,line,width)
                node=sub(root,'text',{'x':str(x),'y':str(y+j*30),'text-anchor':'middle','dominant-baseline':'middle','font-family':'Arial, DejaVu Sans, sans-serif','font-size':str(size),'fill':color})
                node.text=line
                d.text((x*1.5,(y+j*30)*1.5),line,font=font,fill=color,anchor='mm')
            # UC / actor labels already belong to their editable shape.
            if not any(q[0]=='uc' and abs(q[2]+q[4]/2-x)<1 and abs(q[3]+q[5]/2-(len(lines)-1)*15-y)<1 for q in p.items):
                cell(f'text{index}',x-maxwidth/2-8,y-size/2,maxwidth+16,len(lines)*30,'\n'.join(lines),f'text;html=0;whiteSpace=wrap;align=center;fontSize={size};fontFamily=Arial;fontColor={color};')
        elif kind=='edge':
            _,id,source,target,pts,rel=item
            attrs={'points':' '.join(f'{a},{b}' for a,b in pts),'fill':'none','stroke':INK if rel=='association' else BLUE,'stroke-width':'2'}
            if rel!='association':attrs['stroke-dasharray']='9 7'
            sub(root,'polyline',attrs)
            color=INK if rel=='association' else BLUE
            if rel=='association':d.line([(a*1.5,b*1.5) for a,b in pts],fill=color,width=3)
            else:
                for (x1,y1),(x2,y2) in zip(pts,pts[1:]):
                    length=math.hypot(x2-x1,y2-y1)
                    for start in range(0,int(length),16):
                        a,b=start/length,min(start+9,length)/length
                        d.line([((x1+(x2-x1)*a)*1.5,(y1+(y2-y1)*a)*1.5),((x1+(x2-x1)*b)*1.5,(y1+(y2-y1)*b)*1.5)],fill=color,width=3)
                x,y=pts[-1];prev=pts[-2];angle=math.atan2(y-prev[1],x-prev[0]);arrow=[(x-16*math.cos(angle-.45),y-16*math.sin(angle-.45)),(x,y),(x-16*math.cos(angle+.45),y-16*math.sin(angle+.45))]
                sub(root,'polyline',{'points':' '.join(f'{a},{b}' for a,b in arrow),'fill':'none','stroke':BLUE,'stroke-width':'2'})
                d.line([(a*1.5,b*1.5) for a,b in arrow],fill=BLUE,width=3)
            attach=''
            for node_id,index,prefix in [(source,0,'exit'),(target,-1,'entry')]:
                node=next(n for n in p.items if n[0] in ('actor','uc') and n[1]==node_id)
                if node[0]=='uc':_,_,x,y,w,h,_=node
                else:_,_,cx,cy,_=node;x,y,w,h=cx-35,cy-18,70,130
                attach+=f'{prefix}X={(pts[index][0]-x)/w};{prefix}Y={(pts[index][1]-y)/h};{prefix}Perimeter=0;'
            c=E.SubElement(cells,'mxCell',id=id,source=source,target=target,edge='1',parent='1',style=f'edgeStyle=none;{attach}endArrow={"none" if rel=="association" else "open"};endFill=0;dashed={0 if rel=="association" else 1};strokeWidth=2;strokeColor={color};')
            g=E.SubElement(c,'mxGeometry',relative='1',**{'as':'geometry'})
            E.SubElement(g,'mxPoint',x=str(pts[0][0]),y=str(pts[0][1]),**{'as':'sourcePoint'})
            E.SubElement(g,'mxPoint',x=str(pts[-1][0]),y=str(pts[-1][1]),**{'as':'targetPoint'})
    E.ElementTree(root).write(OUT/(p.slug+'.svg'),encoding='utf-8',xml_declaration=True)
    im.save(OUT/(p.slug+'.png'))
E.ElementTree(mx).write(OUT/'use-cases.drawio',encoding='utf-8',xml_declaration=True)
print(f'Rendered {len(pages)} UML pages to {OUT}')
