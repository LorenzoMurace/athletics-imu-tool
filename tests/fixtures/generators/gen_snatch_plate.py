"""Regenerates tests/fixtures/sim-snatch-plate.txt (a simulated recording in the WitMotion .txt format).
Run from the repo root:  python3 tests/fixtures/generators/gen_snatch_plate.py
Prints the true values the regression suite checks against.

The same two snatches as sim-snatch.txt, but the sensor is stuck on the face of a plate, 12.2 cm
from the bar axis (lever arm r = (0.10, 0.07, 0) m in the sensor's frame, sensor z along the bar).
Before the set the plate is spun by hand with the bar resting on the floor (up to 2 turns/s,
slowing over 3 s, 1.9 turns). In each lift the plate turns 120 deg in the turnover and then keeps
spinning on the sleeve (0.8 turns/s, slowing) after the catch. The sensor reading is the specific
force of the sensor point itself, so it includes the centripetal and tangential terms of the spin;
its velocity differs from the bar's by omega x r."""
import os
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","sim-snatch-plate.txt")
import numpy as np, datetime as dt, json
G=9.80665; F=2000; fs=200
R_B=np.array([0.10,0.07,0.0])            # sensor position from the bar axis, sensor frame (m)
def build(segs):
    v=[0.0]
    for d,ve in segs:
        n=int(round(d*F)); v0=v[-1]
        x=(1-np.cos(np.pi*np.arange(1,n+1)/n))/2
        v.extend(v0+(ve-v0)*x)
    return np.array(v)
one=[(2.0,0),(0.6,1.45),(0.25,2.05),(0.27,-0.8),(0.10,0.0),(0.25,-0.6),(0.3,0),(0.4,0),(0.5,0.85),(0.6,0),(1.5,0),
     (0.4,-0.9),(0.5,0),(0.6,0),(0.6,-1.4),(0.686,0)]
PRE=5.0                                   # bar on the floor: still, hand spin of the plate, still
v=build([(PRE,0)]+one+[(3.0,0)]+one[1:]+[(2.0,0)])
p=np.cumsum(v)/F
a=np.gradient(v)*F
t=np.arange(len(v))/F
# plate spin rate about the bar axis (rad/s)
om=np.zeros(len(v))
# hand spin while the bar rests: ramps up over 0.3 s to 2 turns/s, then slows with a 0.8 s time constant
k0=int(1.0*F); k1=int(1.3*F); k2=int(4.3*F)
om[k0:k1]=2*2*np.pi*(1-np.cos(np.pi*np.arange(k1-k0)/(k1-k0)))/2
om[k1:k2]=2*2*np.pi*np.exp(-(np.arange(k2-k1)/F)/0.8)
om[k2-int(0.2*F):k2]*=np.linspace(1,0,int(0.2*F))      # comes to rest
# 120 deg in the turnover (bar decelerating after the pull), then a free spin on the sleeve after the catch
idx=np.where((a<-6))[0]
bursts=np.split(idx,np.where(np.diff(idx)>1)[0]+1)
for b in bursts:
    n=len(b); om[b]+=np.deg2rad(120)*np.sin(np.pi*np.arange(n)/n)**2/(n/F/2)
    s=b[-1]+int(0.3*F); n3=int(2.0*F); nr=int(0.2*F)
    free=0.8*2*np.pi*np.exp(-(np.arange(n3)/F)/0.5)
    free[:nr]*=(1-np.cos(np.pi*np.arange(nr)/nr))/2          # spins up smoothly over 0.2 s
    om[s:s+n3]+=free
    e=b[-1]+int(4.0*F); n2=int(1.5*F); om[e:e+n2]-=np.deg2rad(120)*np.sin(np.pi*np.arange(n2)/n2)**2/(n2/F/2)
th=np.deg2rad(20)+np.cumsum(om)/F
# frames: world z up, bar axis along world y. Sensor z along the bar, x and y in the plate's face, turned 20 deg.
phi=np.deg2rad(20); c,s_=np.cos(phi),np.sin(phi)
M=np.array([[c,s_,0],[0,0,1],[s_,-c,0]])                 # columns: sensor x, y, z in the world at theta = 0
def Ry(th):
    ct,st=np.cos(th),np.sin(th); Z=np.zeros_like(th); O=np.ones_like(th)
    return np.stack([np.stack([ct,Z,st],-1),np.stack([Z,O,Z],-1),np.stack([-st,Z,ct],-1)],-2)
R=Ry(th)@M                                               # sensor -> world, per sample
pS=np.c_[np.zeros_like(p),np.zeros_like(p),p]+np.einsum('kij,j->ki',R,R_B)   # sensor point in the world
aS=np.gradient(np.gradient(pS,axis=0),axis=0)*F*F        # its acceleration
fS=np.einsum('kji,kj->ki',R,aS+np.array([0,0,G]))/G      # specific force in the sensor frame, g
wS=np.einsum('kji,kj->ki',R,np.c_[np.zeros_like(om),om,np.zeros_like(om)])   # angular velocity in the sensor frame
vS=np.gradient(pS,axis=0)*F                              # sensor-point velocity (what an uncorrected sum gives)
rng=np.random.default_rng(7)
sl=slice(0,len(v),F//fs)
acc=fS[sl]+rng.normal(0,0.004,(len(fS[sl]),3)); N=len(acc)
gyr=np.rad2deg(wS[sl])+rng.normal(0,0.15,(N,3))+np.array([0.2,-0.15,0.1])
acc=np.clip(np.round(acc*2048)/2048,-16,16)
t0=dt.datetime(2026,12,15,18,30,0)
with open(OUT,'w') as fo:
    fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
    for k in range(N):
        ts=(t0+dt.timedelta(seconds=(k//10)*0.05)).isoformat(timespec='milliseconds')
        fo.write(ts+'\tWT901BLE67\t'+'\t'.join('%.4f'%x for x in acc[k])+'\t'+'\t'.join('%.3f'%x for x in gyr[k])+'\t0.000\t0.000\t0.000\r\n')
ts_=t[sl]; vs=v[sl]; ps=p[sl]
def truth(i0,i1):
    seg=slice(i0,i1); ipk=i0+np.argmax(vs[seg])
    itop=ipk+np.argmax(vs[ipk:i1]<=0)
    ib=itop+np.argmin(ps[itop:itop+int(2*fs)])
    ifin=ib+np.argmax(ps[ib:ib+int(3*fs)])
    base=ps[i0]
    return dict(peak=vs[ipk],height=ps[itop]-base,drop=ps[itop]-ps[ib],catch=ps[ib]-base,finish=ps[ifin]-base,start=ts_[i0])
dur_one=sum(d for d,_ in one)
L1=(int((PRE+1.5)*fs),int((PRE+dur_one+1.0)*fs)); L2=(int((PRE+dur_one+3.0-0.5)*fs),len(vs)-100)
print(json.dumps([{k:round(float(x),3) for k,x in truth(a_,b_).items()} for a_,b_ in [L1,L2]]))
print('lever arm (m)',round(float(np.linalg.norm(R_B)),4),' hand spin turns',round(float(np.sum(om[:k2])/F/(2*np.pi)),2),
      ' peak spin in the lifts (turns/s)',round(float(np.max(om[k2:])/(2*np.pi)),2))
# what an uncorrected sum would see: the sensor point's own vertical velocity
vSz=vS[sl][:,2]
for name,(i0,i1) in [('lift 1',L1),('lift 2',L2)]:
    print(name,'bar peak %.3f m/s; sensor-point peak %.3f m/s; largest |v_sensor - v_bar| %.3f m/s'%(vs[i0:i1].max(),vSz[i0:i1].max(),np.abs(vSz[i0:i1]-vs[i0:i1]).max()))
print('peak centripetal acceleration during the hand spin %.2f g'%(np.max(om[:k2])**2*np.linalg.norm(R_B)/G))
