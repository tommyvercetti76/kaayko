"""Zebra A (Forge, plains-zebra seed 13000) -> clean cut-out, recoloured. One-off asset build."""
from PIL import Image, ImageFilter, ImageDraw
import numpy as np
from scipy import ndimage as ndi
F='/Users/Rohan/Desktop/Forge/generated/madhubani_animals/portfolio_v5_african_hd1280_seed13000/'
im=Image.open(F+'plains-zebra.png').convert('RGB'); a=np.asarray(im).astype(float)
lum=(0.299*a[...,0]+0.587*a[...,1]+0.114*a[...,2]); sat=a.max(2)-a.min(2)
light=(lum>200)&(sat<40)
lab,n=ndi.label(ndi.binary_erosion(light,iterations=2,border_value=1))
border=sorted(set(np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])).tolist())-{0})
out=np.isin(lab,border)
out=ndi.binary_dilation(out,iterations=3)&(lum>150)
out=ndi.binary_dilation(out,iterations=1)
yy,xx=np.mgrid[0:1280,0:1280]
tail=(yy>590)&(yy<910)&(xx<170-np.clip(yy-780,0,None)*0.6)&(lum>120)
dist=ndi.distance_transform_edt(~out)
mane=(xx>740)&(xx<1075)&(yy<400)&(lum>120)&(dist<9)
fg=~(out|tail|mane)
fg=ndi.binary_opening(fg,iterations=1)
lab2,n2=ndi.label(fg); sizes=ndi.sum(fg,lab2,range(1,n2+1)); fg=lab2==(1+int(np.argmax(sizes)))
alpha=np.asarray(Image.fromarray((fg*255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8)))
ys,xs=np.where(alpha>8); bb=(int(xs.min())-6,int(ys.min())-6,int(xs.max())+7,int(ys.max())+7)
l=np.clip((lum-25)/(215-25),0,1)
def duo(lo,hi):
    rgb=np.array(lo,float)+(np.array(hi,float)-np.array(lo,float))*l[...,None]
    return Image.fromarray(np.dstack([rgb,alpha]).astype('uint8'),'RGBA').crop(bb)
ink=duo([14,14,16],[252,251,234])
# kaay.link's zebra is BLACK AND WHITE (Rohan, 8 Dec 2026: "should be black and white but has blue tint").
# True black vanishes on the page's dark ground, so the cut-out carries a thin white rim.
def rimmed(rim=4):
    hi=np.array([252,252,252],float); rgb=np.array([8,8,10],float)+(hi-np.array([8,8,10],float))*l[...,None]
    big=np.asarray(Image.fromarray((ndi.binary_dilation(fg,iterations=rim)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.9)))
    m=(alpha/255.0)[...,None]; rgb=rgb*m+hi*(1-m)
    return Image.fromarray(np.dstack([rgb,big]).astype('uint8'),'RGBA').crop(bb)
night=rimmed()

# ---- outputs into the kaayko repo ----
import pathlib, sys
K=pathlib.Path('/Users/Rohan/Kaayko_v6/kaayko/src/assets')
# 1. the home card (print master, 802 x 1200, the series' cream)
card=Image.new('RGBA',(802,1200),(252,251,234,255)); w=600; z=ink.resize((w,round(ink.height*w/ink.width)),Image.LANCZOS)
card.alpha_composite(z,((802-w)//2,590-z.height//2)); card.convert('RGB').save(K/'cards/art/kortex.png',optimize=True)
# 2. kaay.link: the night zebra, its head, and the tab icons
D=K/'kaaylink'
n=night.resize((880,round(night.height*880/night.width)),Image.LANCZOS); n.save(D/'zebra.webp','WEBP',quality=86,method=6); print('zebra',n.size)
s=372; bust=night.crop((night.width-s-2,0,night.width-2,s)); bust.resize((160,160),Image.LANCZOS).save(D/'zebra-head.webp','WEBP',quality=88,method=6)
def icon(px,pad,r):
    S=px*4; m=Image.new('L',(S,S),0); ImageDraw.Draw(m).rounded_rectangle((0,0,S-1,S-1),radius=int(S*r),fill=255)
    base=Image.new('RGBA',(S,S),(8,8,10,255)); b=bust.resize((int(S*(1-2*pad)),)*2,Image.LANCZOS); base.alpha_composite(b,(int(S*pad),int(S*pad)))
    ic=Image.new('RGBA',(S,S),(0,0,0,0)); ic.paste(base,(0,0),m); return ic.resize((px,px),Image.LANCZOS)
icon(180,.12,0).convert('RGB').save(D/'icon-180.png'); icon(32,.04,.22).save(D/'icon-32.png'); icon(16,0,.22).save(D/'icon-16.png')
