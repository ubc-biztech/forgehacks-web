import { MeshCanvas } from './mesh-canvas.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const add = (a, b) => a.map((v, i) => v + b[i]);
const mul = (a, n) => a.map(v => v * n);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = a => mul(a, 1 / Math.hypot(...a));
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const SILVER = 'rgba(227,228,223,.64)';
const QUIET = 'rgba(193,198,191,.22)';
const ORANGE = '#ff5b19';
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

// Small orthographic mesh renderer. Geometry stays in world space; one camera
// projects all joints, circuit traces and assembly layers consistently.
class Wireframe {
  constructor(canvas) {
    this.canvas = canvas;
    this.mesh = new MeshCanvas(canvas);
    this.ctx = this.mesh.gl;
    this.width = 1;
    this.height = 1;
    this.items = [];
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    this.width = width;
    this.height = height;
    this.mesh.resize(width, height);
  }

  begin({ yaw = .6, elevation = .32, scale = 1, center = [0, 0, 150], offset = [.5, .5] } = {}) {
    this.items.length = 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ce = Math.cos(elevation), se = Math.sin(elevation);
    this.view = [sy * ce, cy * ce, se];
    this.project = point => {
      const [x, y, z] = sub(point, center);
      const across = x * cy - y * sy;
      const depth = x * sy + y * cy;
      return [this.width * offset[0] + across * scale, this.height * offset[1] + (depth * se - z * ce) * scale, depth * ce + z * se];
    };
  }

  path(points, stroke = SILVER, fill = null, width = .7, close = false, dash = []) {
    const projected = points.map(this.project);
    this.items.push({ points: projected, stroke, fill, width, close, dash });
  }

  ring(center, radius, axis = [0, 0, 1], stroke = SILVER, segments = 32) {
    const n = unit(axis), u = unit(cross(n, Math.abs(n[2]) > .9 ? [0, 1, 0] : [0, 0, 1])), v = cross(n, u);
    const points = Array.from({ length: segments }, (_, i) => add(center, add(mul(u, Math.cos(i / segments * TAU) * radius), mul(v, Math.sin(i / segments * TAU) * radius))));
    this.path(points, stroke, null, .7, true);
  }

  cylinder(a, b, r1, r2 = r1, { stroke = SILVER, segments = 20, rings = 2, fill = 'rgba(10,12,11,.7)' } = {}) {
    const axis = unit(sub(b, a)), u = unit(cross(axis, Math.abs(axis[2]) > .9 ? [0, 1, 0] : [0, 0, 1])), v = cross(axis, u);
    const loop = (at, r) => Array.from({ length: segments }, (_, i) => add(at, add(mul(u, Math.cos(i / segments * TAU) * r), mul(v, Math.sin(i / segments * TAU) * r))));
    const base = loop(a, r1), top = loop(b, r2);
    for (let i = 0; i < segments; i++) this.path([base[i], base[(i+1)%segments], top[(i+1)%segments], top[i]], stroke, fill, .55, true);
    this.path(top, stroke, fill, .85, true);
    this.path(base, stroke, null, .85, true);
    for (let j = 1; j < rings; j++) this.path(loop(add(a, mul(sub(b, a), j / rings)), mix(r1, r2, j / rings)), QUIET, null, .5, true);
  }

  box(center, size, { stroke = SILVER, fill = 'rgba(13,15,14,.9)' } = {}) {
    const [x, y, z] = center, [w, d, h] = size.map(n => n / 2);
    const p = [[x-w,y-d,z-h],[x+w,y-d,z-h],[x+w,y+d,z-h],[x-w,y+d,z-h],[x-w,y-d,z+h],[x+w,y-d,z+h],[x+w,y+d,z+h],[x-w,y+d,z+h]];
    for (const ids of [[0,1,2,3],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]]) this.path(ids.map(i => p[i]), stroke, fill, .7, true);
  }

  // Extrude each link with round ends. Its outline meets each bearing in one
  // continuous arc, even as the links fold past one another.
  link(a, b, width, front, r1, r2) {
    const length = Math.hypot(...sub(b, a));
    const axis = unit(sub(b, a)), side = cross(axis, [0, 1, 0]);
    const point = (d, s, y) => [
      a[0] + axis[0] * d + side[0] * s, y, a[2] + axis[2] * d + side[2] * s
    ];
    const steps = 40;
    const arc = (d, radius, halfWidth, sign) => {
      const span = Math.PI - Math.asin(halfWidth / radius);
      return Array.from({ length: steps + 1 }, (_, i) => {
        const t = (2 * i / steps - 1) * span;
        return [d + sign * radius * Math.cos(t), sign * radius * Math.sin(t)];
      });
    };
    const startArc = arc(0, r1, width / 2, -1);
    const endArc = arc(length, r2, width * .36, 1);
    const outline = [...startArc, ...endArc];
    const back = front - 19;
    const rim = y => outline.map(([d, s]) => point(d, s, y));
    const near = rim(front), far = rim(back);
    // Only outline the corners and the silhouette of the curved sidewall.
    const facing = near.map(([x, , z], i) => {
      const next = near[(i + 1) % near.length];
      return (next[2] - z) * this.view[0] > (next[0] - x) * this.view[2];
    });
    for (let i = 0; i < outline.length; i++) {
      const next = (i + 1) % outline.length;
      this.path([near[i], far[i], far[next], near[next]], null, '#141514');
      const corner = i % startArc.length === 0 || next % startArc.length === 0;
      if (corner || facing[i] !== facing.at(i - 1)) this.path([near[i], far[i]]);
    }
    // A triangle fan per round end plus one convex bridge, so no triangle
    // spans the two concave shoulders of the tapered shaft.
    const n = startArc.length;
    const ca = point(0, 0, front), cb = point(length, 0, front);
    const fill = '#0c0e0d';
    this.path([ca, ...near.slice(0, n)], null, fill);
    this.path([cb, ...near.slice(n)], null, fill);
    this.path([ca, near[n - 1], near[n], cb, near.at(-1), near[0]], null, fill);
    this.path(near, SILVER, null, .9, true);
    this.path(far, SILVER, null, .8, true);

    const face = (d, s) => point(d, s, front + .3);
    const start = r1 + 4, end = length - r2 - 4;
    const u = width*.34, v = width*.24;
    this.path([face(start,-u+3),face(start+3,-u),face(end-3,-v),face(end,-v+3),
      face(end,v-3),face(end-3,v),face(start+3,u),face(start,u-3)], '#777873','#1c1d1c',.85,true);
    for (const sign of [-1,1]) {
      this.ring(face(start+5,sign*(u-5)),1.25,[0,1,0],QUIET,10);
      this.ring(face(end-5,sign*(v-4)),1.25,[0,1,0],QUIET,10);
    }
    for (let i=0; i<3; i++) {
      const d = start + 14 + i*4.7;
      this.path([face(d,-u*.58),face(d+4,u*.58)], width > 35 ? ORANGE : '#696b67',  null, 2.35);
    }
    this.path([face(start+37,0),face(end-6,0)], QUIET);
  }

  render() {
    this.mesh.render(this.items);
  }
}

function armPose(time) {
  const cycle = (time + 4.25) / 10, phase = cycle % 1;
  const source = Math.floor(cycle) % 2 ? -28 : -110;
  const destination = source === -110 ? -28 : -110;
  const poses = [
    [0, -62, 204, 24], [.12, source, 165, 24], [.24, source, 83, 24],
    [.30, source, 83, 19], [.43, source, 195, 19],
    [.59, destination, 195, 19], [.71, destination, 83, 19],
    [.77, destination, 83, 24], [.86, destination, 153, 24], [1, -62, 204, 24]
  ];
  const next = poses.findIndex(pose => pose[0] > phase);
  const a = poses[Math.max(0, next - 1)], b = poses[next];
  const t = smooth((phase - a[0]) / (b[0] - a[0]));
  const [x, z, opening] = [1, 2, 3].map(index => mix(a[index], b[index], t));
  const payload = phase < .30 ? [source, 0, 19] : phase < .71 ? [x, 0, z - 64] : [destination, 0, 19];
  return { x, z, opening, payload, phase };
}

// The arm and the pocket synth share the same chip, down to the etched F.
function drawChip(r, origin) {
  const at = (x,y,z) => add(origin,[x,y,z]);
  r.box(origin,[28,28,9],{stroke:'#ff815a',fill:'#973215'});
  r.box(at(0,0,5),[23,23,1],{stroke:'#ffb79a',fill:ORANGE});
  r.ring(at(-8,-8,5.6),1,[0,0,1],'#fff5e8',10);
  for (const [x,y,w,h] of [[-4,-6.5,2.8,13],[-1.2,-6.5,7,2.5],[-1.2,-1.5,5.8,2.5]]) {
    r.path([[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([u,v])=>at(u,v,5.6)),null,'#fff2da');
  }
  for (const sign of [-1,1]) for (let i=0;i<8;i++) {
    const x=(i-3.5)*3.4;
    r.path([at(x,sign*14,0),at(x,sign*16,-1),at(x,sign*17,-6)],SILVER,null,1.1);
  }
}

function drawArm(r, time, pointer, scroll) {
  const pose = armPose(time);
  const scale = Math.min(r.width / 330, r.height / 312);
  r.begin({ yaw: -.5 + pointer.x * .12 + scroll * .18, elevation: .3 + pointer.y * .045, scale, center: [-12, 0, 126], offset: [.5, .5] });
  for (let i = -3; i <= 3; i++) {
    r.path([[-150,i*30,-3],[125,i*30,-3]], 'rgba(185,190,181,.09)');
    r.path([[-120+i*40,-90,-3],[-120+i*40,90,-3]], 'rgba(185,190,181,.09)');
  }
  r.ring([60,0,-2],65,[0,0,1],'rgba(255,91,25,.25)',48);
  r.box([60,0,3],[92,78,8]);
  for (const x of [25,95]) for (const y of [-28,28]) r.cylinder([x,y,7],[x,y,12],4,4,{segments:8});
  r.cylinder([60,0,8],[60,0,23],35,35,{rings:3,segments:24});
  r.cylinder([60,0,23],[60,0,52],27,23,{rings:2,segments:16,stroke:'#676763',fill:'#1e1f1d'});
  r.cylinder([60,0,22],[60,0,26],31,31,{segments:24,stroke:'#a55233',fill:'#b7431f'});
  r.cylinder([60,0,52],[60,0,58],23,23,{segments:24});

  // Solve the shoulder and elbow together; the wrist stays vertical throughout
  // the work cycle, and both links retain their actual lengths.
  const shoulder = [60,0,78], wrist = [pose.x,0,pose.z];
  const dx = wrist[0] - shoulder[0], dz = wrist[2] - shoulder[2];
  const reach = Math.hypot(dx, dz), upper = 149, forearm = 130;
  const angle = Math.atan2(dz, dx) - Math.acos(clamp((upper*upper + reach*reach - forearm*forearm) / (2*upper*reach), -1, 1));
  const elbow = add(shoulder, [Math.cos(angle)*upper,0,Math.sin(angle)*upper]);
  // Leave clearance between the two rotating leaves of the hinge.
  r.link(shoulder, elbow, 40, -1, 29, 25);
  r.link(elbow, wrist, 31, 20, 25, 17);

  const axle = { segments: 24, stroke: '#575855', fill: '#111210' };
  r.cylinder(add(shoulder, [0,-1,0]), add(shoulder, [0,23,0]), 28, 28, axle);
  r.cylinder(add(elbow, [0,-1,0]), add(elbow, [0,1,0]), 22, 22, axle);
  r.cylinder(add(wrist, [0,-17,0]), add(wrist, [0,1,0]), 16, 16, axle);

  const joint = (point, radius, depth, rotation, accent = SILVER) => {
    const at = y => add(point, [0, y, 0]);
    const front = at(depth), cap = at(depth + 2.2);
    const bearing = { stroke: null, rings: 1, segments: 56 };
    r.cylinder(at(depth - 3), front, radius, radius, { ...bearing, fill: '#0e0f0e' });
    r.ring(at(depth - 3), radius, [0,1,0], SILVER, 56);
    r.ring(front, radius, [0,1,0], SILVER, 56);
    r.cylinder(front, cap, radius * .73, radius * .65, { ...bearing, fill: '#222320' });
    r.ring(front, radius * .73, [0,1,0], QUIET, 56);
    r.ring(cap, radius * .65, [0,1,0], accent, 56);
    r.ring(cap, radius * .46, [0,1,0], QUIET, 40);
    r.ring(cap, radius * .26, [0,1,0], QUIET, 6);
    for (let i = 0; i < 8; i++) {
      const theta = rotation + i / 8 * TAU;
      const bolt = add(front, [Math.cos(theta) * radius * .85, .1, Math.sin(theta) * radius * .85]);
      r.ring(bolt, radius * .06, [0,1,0], '#a4a4a2', 6);
    }
  };
  joint(shoulder, 29, 26, angle);
  joint(elbow, 25, 23, Math.atan2(wrist[2] - elbow[2], wrist[0] - elbow[0]), ORANGE);
  joint(wrist, 17, 23, 0);
  r.cylinder(wrist,add(wrist,[0,0,-27]),12,11,{rings:3,segments:20});
  r.box(add(wrist,[0,0,-32]),[56,18,10],{fill:'#232421'});
  r.box(add(wrist,[0,9.2,-32]),[40,1,3],{stroke:QUIET});
  r.box(add(wrist,[0,10,-32]),[10,.7,1.7],{stroke:null,fill:ORANGE});
  for (const sign of [-1,1]) {
    r.box(add(wrist, [sign * pose.opening, 0, -49.5]), [4, 13, 25]);
    r.box(add(wrist, [sign * (pose.opening - 1.5), 0, -64]), [7, 13, 4]);
  }
  const cable = [];
  const start = add(shoulder,[-22,-25,0]), middle = add(elbow,[0,-29,20]), end = add(wrist,[0,-22,0]);
  for (let i=0;i<=32;i++) {
    const t=i/32,u=1-t;
    cable.push(add(add(mul(start,u*u),mul(middle,2*u*t)),mul(end,t*t)));
  }
  r.path(cable,'#8d8d86',null,1.25);
  r.path(cable.map(point=>add(point,[-3,0,0])),QUIET,null,.8);

  for (const x of [-110,-28]) {
    const engaged = Math.abs(pose.payload[0]-x)<1 && pose.payload[2]<19.2;
    const contact = engaged ? ORANGE : '#74645a';
    r.box([x,0,6],[62,62,9],{stroke:'#757772',fill:'#161715'});
    r.box([x,0,11.5],[57,57,2],{stroke:'#a6a7a2',fill:'#262421'});
    r.box([x,0,13],[30,30,1],{stroke:contact,fill:'#0f0f0e'});
    r.box([x,31.3,6],[13,.6,1.5],{stroke:null,fill:contact});
    for (const dx of [-25,25]) for (const y of [-25,25]) {
      r.ring([x+dx,y,12.7],1.6,[0,0,1],SILVER,8);
    }
    for (const sign of [-1,1]) for (let i=0;i<8;i++) {
      const u=(i-3.5)*3.4;
      r.path([[x+u,sign*15,12.8],[x+u,sign*20,12.8],[x+u*1.45,sign*24,12.8]],contact);
      r.path([[x+sign*15,u,12.8],[x+sign*20,u,12.8],[x+sign*24,u*1.45,12.8]],contact);
    }
  }
  drawChip(r, pose.payload);
  r.render();
}

// The keybed, display and PCB all use the same orthographic camera. The
// HTML buttons sit on the actual key faces so touch and keyboard focus agree.
function drawSynth(r, progress, keys, note) {
  const board = 14 + 31 * (1 - smooth(progress / .55));
  const screen = board + 11 + 38 * (1 - smooth((progress - .46) / .54));
  const chip = board + 8 + 21 * (1 - smooth((progress - .28) / .48));
  const scale = Math.min(r.width / 270, r.height / 211);
  const pressed = note.age < .17;
  const energy = Math.exp(-note.age * 3);
  r.begin({yaw: .31, elevation: .82, scale, center: [0, 0, mix(40, 11, progress)]});

  // Base plate, standoffs and exposed board edge.
  r.box([0,0,0],[220,134,6],{stroke:'#999992',fill:'#121313'});
  for (const x of [-103,103]) for (const y of [-60,60]) {
    r.cylinder([x,y,3],[x,y,12],3,3,{stroke:QUIET,segments:10});
    if (board > 15) r.path([[x,y,12],[x,y,board-2]],ORANGE,null,.8,false,[2,5]);
  }
  r.box([0,0,board],[220,134,4],{stroke:'#d7d6ce',fill:'#20211f'});
  for (const x of [-103,103]) for (const y of [-60,60]) {
    r.ring([x,y,board+2.2],3,[0,0,1],SILVER,12);
    r.path([[x-1.5,y,board+2.2],[x+1.5,y,board+2.2]],SILVER);
  }
  for (let i=0; i<8; i++) {
    const x=-87.5+i*25;
    r.path([[x,19,board+2.3],[x,5-i*.96,board+2.3],[x+7,-2-i*.96,board+2.3],[x+7,-15,board+2.3]],QUIET);
    r.ring([x,8,board+2.3],1,[0,0,1],ORANGE,8);
  }

  // A mounted display with a scope trace driven by the most recent note.
  for (const x of [-89,-13]) for (const y of [-49,-13]) {
    r.cylinder([x,y,board+2],[x,y,board+9],1.6,1.6,{segments:6,stroke:QUIET});
    if (screen > board+12) r.path([[x,y,board+9],[x,y,screen-2]],QUIET,null,.8,false,[3,4]);
  }
  r.box([-51,-31,screen],[94,52,4],{stroke:SILVER,fill:'#141514'});
  r.box([-51,-31,screen+2.6],[85,44,1],{stroke:'#a6a49a',fill:'#0a0b0b'});
  const z = screen+3.5;
  for (let x=-81; x<=-21; x+=10) r.path([[x,-51,z],[x,-11,z]],QUIET);
  for (let y=-46; y<=-16; y+=7.5) r.path([[-91,y,z],[-11,y,z]],QUIET);
  const trace=[];
  for (let i=0;i<=96;i++) {
    const phase=i/96*TAU*2*note.ratio-note.age*13;
    trace.push([-90+i*78/96,-31+(8+9*energy)*Math.sin(phase)*smooth((progress-.8)*5),z+.3]);
  }
  r.path(trace,ORANGE,null,1.65);

  // Leaded microcontroller and the signal level LEDs.
  drawChip(r,[73,-31,chip]);
  for (const y of [-46,-15]) {
    r.cylinder([21,y,board+2],[21,y,board+13],11,11,{stroke:'#a9a9a0',segments:24,fill:'#171818'});
    const angle = (y === -46 ? -.85 : .65) + energy*.32;
    r.path([[21,y,board+13.4],[21+Math.sin(angle)*9,y-Math.cos(angle)*9,board+13.4]],'#ffe7ca',null,2);
  }
  for (let i=0;i<8;i++) {
    const lit=i<=Math.round(energy*7);
    r.box([41,-10-i*6,board+3],[6,3,1.6],{stroke:null,fill:lit?ORANGE:'#594338'});
  }

  const top=board+13;
  for (let i=0;i<8;i++) {
    const x=-87.5+i*25, down=i===note.index && pressed;
    r.box([x,34,board+5],[22,40,6],{stroke:'#474742',fill:'#121312'});
    r.box([x,34,top-3-(down?3:0)],[21,38,6],{stroke:'#282823',fill:down?ORANGE:'#8b8a83'});
    const face = top-(down?3:0)+.1;
    r.path([[x-10.5,15,face],[x+10.5,15,face],[x+10.5,53,face],[x-10.5,53,face]],null,down?'#ff7545':'#edeae2');
  }
  r.render();
  const [left, upper] = r.project([-100,15,top]);
  const [right, end] = r.project([100,15,top]);
  const [near, lower] = r.project([-100,53,top]);
  keys.style.transform = `matrix(${(right-left)/800},${(end-upper)/800},${(near-left)/152},${(lower-upper)/152},${left},${upper})`;
}

export function mountHardware(canvas, { reducedMotion, getProgress = () => 0 }) {
  const renderer=new Wireframe(canvas);
  if(!renderer.ctx) return;
  let visible=false, frame=0, last=0, elapsed=0, pointer={x:0,y:0}, target={x:0,y:0}, progress=0;
  const isArm=canvas.dataset.scene==='arm';
  let playing = true;
  const parent=canvas.parentElement;
  const keys=parent.querySelector('.keys');
  const note={index:0, ratio:1, age:2, start:-Infinity};
  const fine=matchMedia('(pointer: fine)');

  function render(now) {
    frame=0;
    if(!visible||document.hidden||renderer.mesh.lost) return;
    const nextProgress = reducedMotion.matches ? (isArm ? 0 : 1) : getProgress();
    const dt=last?Math.min((now-last)/1000,.05):0;
    last=now;
    if (isArm && playing && !reducedMotion.matches) elapsed+=dt;
    note.age=reducedMotion.matches ? 2 : clamp((now-note.start)/1000,0,2);
    const ease=!playing?0:reducedMotion.matches?1:1-Math.exp(-dt*7);
    pointer.x=mix(pointer.x,target.x,ease);
    pointer.y=mix(pointer.y,target.y,ease);
    if (playing) progress=nextProgress;
    if(isArm) drawArm(renderer,elapsed,pointer,progress);
    else drawSynth(renderer,progress,keys,note);
    parent.classList.add('scene-ready');
    const moving = isArm ? playing && !reducedMotion.matches : note.age < 2;
    if(moving) frame=requestAnimationFrame(render);
  }
  function wake() {if(!frame&&visible&&!document.hidden) frame=requestAnimationFrame(render);}
  function stop() {cancelAnimationFrame(frame);frame=0;last=0;}
  renderer.mesh.onLost=()=>{stop();parent.classList.remove('scene-ready');};
  renderer.mesh.onRestore=()=>{renderer.resize();wake();};
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)wake();else stop();});
  observer.observe(parent);
  const resize=new ResizeObserver(()=>{renderer.resize();wake();});
  resize.observe(parent);
  parent.addEventListener('pointermove',event=>{
    if(!isArm||!playing||!fine.matches||reducedMotion.matches) return;
    const rect=parent.getBoundingClientRect();
    target={x:clamp((event.clientX-rect.left)/rect.width*2-1,-1,1),y:clamp((event.clientY-rect.top)/rect.height*2-1,-1,1)};
    wake();
  },{passive:true});
  parent.addEventListener('pointerleave',()=>{target={x:0,y:0};wake();});
  document.addEventListener('visibilitychange',()=>document.hidden?stop():wake());
  reducedMotion.addEventListener('change',()=>{stop();target={x:0,y:0};wake();});
  renderer.resize();
  function playNote(index, ratio) {
    note.index = index;
    note.ratio = ratio;
    note.start = performance.now();
    wake();
  }
  return { wake, playNote, setPlaying(on) {
    playing = on;
    if (on) wake();
    else stop();
  } };
}

function drawFigure(r, kind, active, time) {
  r.begin({yaw:.65,elevation:.44,scale:Math.min(r.width/230,r.height/160),center:[0,0,29],offset:[.5,.57]});
  if(kind==='network') {
    const points=[[-57,-20,0],[36,-36,0],[40,43,0]];
    for(const p of points) r.path([[0,0,0],p],'rgba(255,91,25,.65)');
    r.box([0,0,5],[28,28,10],{stroke:ORANGE});
    points.forEach((p,i)=>{
      const z=7+active*(i===1?23:10);
      r.box([p[0],p[1],z],[38,46,4]);
      r.ring([p[0],p[1]-9,z+2.5],5,[0,0,1],SILVER,16);
      r.path([[p[0]-9,p[1]+3,z+2.5],[p[0]+9,p[1]+3,z+2.5]],QUIET);
      r.path([[p[0]-6,p[1]+9,z+2.5],[p[0]+6,p[1]+9,z+2.5]],QUIET);
    });
  } else if(kind==='chip') {
    r.box([0,0,0],[88,88,3],{stroke:QUIET});
    const z=13+active*23;
    r.box([0,0,z],[54,54,12],{stroke:ORANGE});
    r.box([0,0,z+6.5],[36,36,1]);
    for(let i=0;i<8;i++) for(const sign of [-1,1]) {
      const n=-21+i*6;
      r.path([[sign*28,n,z],[sign*36,n,z-5],[sign*36,n,2]],SILVER);
      r.path([[n,sign*28,z],[n,sign*36,z-5],[n,sign*36,2]],SILVER);
      r.path([[sign*36,n,1],[sign*43,n,1]],QUIET);
    }
  } else if(kind==='scope') {
    r.box([0,0,24],[104,47,65]);
    r.path([[-43,24,45],[24,24,45],[24,24,8],[-43,24,8]],ORANGE,'#090a09',.8,true);
    for(let i=0;i<5;i++) r.path([[-40,24.2,13+i*6],[21,24.2,13+i*6]],QUIET,null,.4);
    const wave=[];
    for(let i=0;i<=64;i++) wave.push([-40+i*61/64,24.4,27+Math.sin(i*.24-time*2)*11*(.3+active*.7)]);
    r.path(wave,ORANGE,null,.95);
    for(const z of [14,34,48]) {
      r.cylinder([37,24,z],[37,29,z],4,4,{segments:12});
      r.path([[37,29.1,z],[37+Math.cos(active*3)*3,29.1,z+Math.sin(active*3)*3]],ORANGE);
    }
    r.box([-31,0,-11],[9,34,5]);r.box([31,0,-11],[9,34,5]);
  } else {
    for(let i=0;i<3;i++) {
      const x=(i-1)*active*34, z=i*(9+active*11);
      r.box([x,0,z],[76,56,3],{stroke:i===1?ORANGE:SILVER});
      for(const dx of [-30,30]) for(const y of [-21,21]) r.ring([x+dx,y,z+1.7],2,[0,0,1],QUIET,8);
      r.box([x,0,z+6],[21,18,9],{stroke:QUIET});
    }
  }
  r.render();
}

export function mountFigure(element, reducedMotion) {
  const canvas=document.createElement('canvas');
  const r=new Wireframe(canvas);
  if(!r.ctx) return;
  element.append(canvas);
  const card=element.closest('article');
  let visible=false, hovered=false, active=0, target=0, frame=0, last=0, time=0, previewed=false, previewTimer;
  function tick(now) {
    frame=0;
    if(!visible||document.hidden||r.mesh.lost) return;
    const dt=Math.min((now-last)/1000,.05)||.016;last=now;time+=dt;
    active=reducedMotion.matches?0:mix(active,target,1-Math.exp(-dt*7));
    drawFigure(r,element.dataset.figure,active,time);
    if(!reducedMotion.matches&&(Math.abs(active-target)>.002||(hovered&&element.dataset.figure==='scope'))) frame=requestAnimationFrame(tick);
  }
  function wake(){if(!frame&&visible&&!document.hidden)frame=requestAnimationFrame(tick);}
  function stop(){cancelAnimationFrame(frame);frame=0;last=0;}
  r.mesh.onLost=stop;
  r.mesh.onRestore=()=>{r.resize();wake();};
  const observer=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;
    if(!visible){stop();return;}
    if(!previewed&&!reducedMotion.matches){previewed=true;target=1;previewTimer=setTimeout(()=>{if(!hovered)target=0;wake();},1100);}
    wake();
  },{threshold:.25});
  observer.observe(element);
  new ResizeObserver(()=>{r.resize();wake();}).observe(element);
  card.addEventListener('pointerenter',()=>{hovered=true;target=1;wake();});
  card.addEventListener('pointerleave',()=>{hovered=false;target=0;wake();});
  reducedMotion.addEventListener('change',()=>{clearTimeout(previewTimer);target=0;stop();wake();});
  document.addEventListener('visibilitychange',()=>document.hidden?stop():wake());
  r.resize();
}
