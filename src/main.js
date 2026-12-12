import { mountHardware, mountFigure } from './hardware.js';
import { mountAudienceChart } from './audience-chart.js';

const header = document.querySelector('.site-header');
const menu = document.querySelector('.menu-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  header.classList.toggle('menu-open', open);
}

menu.hidden = false;
header.classList.add('menu-ready');
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
header.addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});
document.addEventListener('click', event => { if (!header.contains(event.target)) setMenu(false); });
header.addEventListener('focusout', event => { if (!header.contains(event.relatedTarget)) setMenu(false); });
matchMedia('(max-width: 800px)').addEventListener('change', () => setMenu(false));

const arm = mountHardware(document.querySelector('[data-scene="arm"]'), {
  reducedMotion, getProgress: () => Math.min(1, scrollY / innerHeight)
});
if (arm) {
  const toggle = document.querySelector('.motion-toggle');
  let playing = true;
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    playing = !playing;
    arm.setPlaying(playing);
    toggle.setAttribute('aria-label', playing ? 'Pause robot arm' : 'Play robot arm');
    toggle.querySelector('path').setAttribute('d', playing ? 'M8 5v14M16 5v14' : 'M6 4v16l13-8Z');
  });
}

// No audio context or sound until the visitor deliberately plays a key.
function mountKeys(element, board) {
  const keyboard = element.querySelector('.keys');
  const hint = element.parentElement.querySelector('figcaption');
  if (matchMedia('(hover: hover)').matches) hint.textContent = 'Click a key, then try your keyboard';
  const letters = 'ASDFGHJK';
  const pitches = [0, 2, 4, 5, 7, 9, 11, 12];
  let audio;

  async function play(index) {
    const ratio = 2 ** (pitches[index] / 12);
    board.playNote(index, ratio);
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') await audio.resume();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const start = audio.currentTime;
      oscillator.type = 'triangle';
      oscillator.frequency.value = 261.63 * ratio;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(.13, start + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, start + 1.1);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + 1.12);
    } catch {
      hint.textContent = 'Audio is unavailable in this browser.';
    }
  }

  for (const [index, letter] of [...letters].entries()) {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = letter;
    key.setAttribute('aria-keyshortcuts', letter);
    key.addEventListener('click', () => {
      key.focus({preventScroll: true});
      play(index);
    });
    keyboard.append(key);
  }
  keyboard.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const index = letters.indexOf(event.key.toUpperCase());
    if (index !== -1) play(index);
  });
}

// The board assembles as it passes through the viewport, with no pinned scroll.
const assembly = document.querySelector('.assembly-art');
const figure = document.querySelector('.audience-chart');
let assemblyProgress = 0;
let audienceProgress = 0;
const board = mountHardware(assembly.querySelector('canvas'), {
  reducedMotion, getProgress: () => assemblyProgress
});
if (board && window.AudioContext) mountKeys(assembly, board);
const chart = mountAudienceChart(figure, { reducedMotion, getProgress: () => audienceProgress });
for (const share of document.querySelectorAll('.audience-years dd')) {
  share.parentElement.style.setProperty('--share', share.textContent);
}
document.querySelectorAll('.partner-figure').forEach(element => mountFigure(element, reducedMotion));

let scrollFrame = 0;
function updateScroll() {
  scrollFrame = 0;
  const model = assembly.getBoundingClientRect();
  const graph = figure.getBoundingClientRect();
  assemblyProgress = Math.max(0, Math.min(1, (innerHeight - model.top) / Math.min(innerHeight * .68, model.height * .94)));
  audienceProgress = Math.max(0, Math.min(1, (innerHeight * .92 - graph.top) / Math.min(innerHeight * .64, graph.height * 1.15)));
  board?.wake();
  chart?.wake();
  arm?.wake();
}
function scheduleScroll() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
}
addEventListener('scroll', scheduleScroll, { passive: true });
addEventListener('resize', scheduleScroll);
addEventListener('pageshow', scheduleScroll);
document.fonts.ready.then(scheduleScroll);
updateScroll();

document.querySelectorAll('.faq details').forEach(details => {
  details.addEventListener('toggle', () => {
    if (details.open && !reducedMotion.matches) {
      details.querySelector('div').animate(
        [{ opacity: .45, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'none' }],
        { duration: 220, easing: 'ease-out' }
      );
    }
  });
});
