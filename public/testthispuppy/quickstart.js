'use strict';
// Keep deep links from the previous public page working.
const legacy = new Set(['why','pillars','checks','test-first','types','testing-stack','tools','ai-fit']);
if (legacy.has(location.hash.slice(1))) location.replace('/testthispuppy/workbench.html'+location.hash);
else document.getElementById('tab-code').click();
// Use the existing actual lint engine and its JS sample; add a CSS sample choice.
const language = document.getElementById('code-language');
const sample = document.getElementById('code-sample');
const originalSample = sample.onclick;
sample.onclick = () => {
  if (language.value === 'css') document.getElementById('code-text').value = 'p { colr: red; width: big; display: pineapple; }';
  else originalSample();
};

document.getElementById('play-demo').addEventListener('click', () => {
  const frame = document.createElement('iframe');
  frame.title = 'TestThisPuppy demonstration';
  frame.src = 'https://www.youtube-nocookie.com/embed/YNfT-hVdMDQ?autoplay=1';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  document.getElementById('demo-player').replaceChildren(frame);
});

// The mascot mirrors the actual report, never manufactures a verdict.
// Input/setup errors and review-only findings stay neutral.
function puppyMood(summary) {
  const text = summary.textContent.trim();
  if (text === 'Running...') return 'running';
  if (!text.startsWith('Finished:')) return 'idle';
  if (summary.classList.contains('good')) return 'pass';
  if (summary.classList.contains('bad')) return 'fail';
  return 'review';
}
// One result cue only; mute setting is local and never affects test verdicts.
const puppySound=document.getElementById('puppy-sound');
const puppySoundKey='ttp-puppy-sounds';
try { puppySound.checked=localStorage.getItem(puppySoundKey)!=='off'; } catch (_) {}
let resultAudio=null;
puppySound.addEventListener('change',()=>{
  try { localStorage.setItem(puppySoundKey,puppySound.checked?'on':'off'); } catch (_) {}
  if(!puppySound.checked && resultAudio)resultAudio.pause();
});
function playPuppySound(mood){
  if(!puppySound.checked || !['pass','fail'].includes(mood))return;
  if(resultAudio)resultAudio.pause();
  resultAudio=new Audio('/testthispuppy/puppy-'+(mood==='pass'?'bark':'whimper')+'.wav');
  resultAudio.volume=.45;
  resultAudio.play().catch(()=>{});
}
for (const kind of ['code','http']) {
  const summary = document.getElementById(kind + '-summary');
  const sprite = summary.closest('.workspace-output').querySelector('.puppy-sprite');
  function updatePuppy(records) {
    const mood = puppyMood(summary);
    // Repeated tests replay the result, even if the verdict is unchanged.
    if (sprite.dataset.mood === mood && (mood === 'pass' || mood === 'fail')) {
      sprite.dataset.mood = 'idle';
      void sprite.offsetWidth;
    }
    sprite.dataset.mood = mood;
    if (records && records.length) playPuppySound(mood);
  }
  new MutationObserver(updatePuppy).observe(summary, {attributes:true,attributeFilter:['class'],childList:true,subtree:true,characterData:true});
  updatePuppy();
}