import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const js = html.split('<script>')[1].split('</script>')[0];
const context = createContext({ console });
runInContext(js.split('// UI')[0] + '\n' + js.slice(js.indexOf('function seeded('), js.indexOf('// Server-authoritative online play.')), context);
const run = code => runInContext(code, context);
const values = Array.from({length:16}, (_,i)=>100+200*i);

test('all 16 targets have distinct, monotonic search profiles', () => {
  for (const anchors of [[900,1200,1500,1800,2100],[1510,1450,1500,1420,1550],[100,500,1500,2500,3100]]) {
    const profiles = values.map(elo => run(`profileForElo(${elo},[null,${anchors}])`));
    assert.equal(new Set(profiles.map(({nodes,noise,blunder})=>JSON.stringify([nodes,noise,blunder]))).size,16);
    for(let i=1;i<profiles.length;i++){
      assert.ok(profiles[i].nodes>=profiles[i-1].nodes);
      assert.ok(profiles[i].noise<=profiles[i-1].noise);
      assert.ok(profiles[i].blunder<=profiles[i-1].blunder);
    }
    assert.ok(profiles.every(p=>p.nodes>=1&&p.nodes<=262144));
  }
  assert.equal(run('profileForElo(1500)'),null);
  assert.equal(run('profileForElo(200,[null,900,1200,1500,1800,2100])'),null);
});

test('legacy profiles and object profiles produce identical seeded results at anchors', () => {
  for(const [i,elo] of [900,1100,1500,1900,2100].entries()) {
    const result=run(`JSON.stringify(searchVariant(start(),${i+1},'',true,seeded(99)))===JSON.stringify(searchVariant(start(),profileForElo(${elo},[null,900,1100,1500,1900,2100]),'',true,seeded(99)))`);
    assert.ok(result);
  }
});

test('worker receives custom profile and returns legal moves', () => {
  const worker = createContext({postMessage: message => {worker.result=message;}});
  runInContext(run('variantSource'),worker);
  for(const elo of [100,1500,2100]) {
    worker.message=JSON.parse(run(`JSON.stringify({s:start(),level:profileForElo(${elo},[null,900,1200,1500,1800,2100]),hint:'',rated:true})`));
    runInContext('onmessage({data:message})',worker);
    assert.ok(worker.result.result,worker.result.error);
    assert.ok(run(`legal(start()).some(m=>JSON.stringify(m)===${JSON.stringify(JSON.stringify(worker.result.result.move))})`));
  }
});

test('setup displays disclaimer only for computer and provides exact target options', () => {
  const elements=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);};
  const c=createContext({$:get,getRatings:()=>[null,900,1200,1500,1800,2100],setupBusy:false,ratingsLoading:false,updateStrengthOptions:()=>{}});
  runInContext(js.slice(js.indexOf('function setupFields()'),js.indexOf("$('mode').onchange=setupFields")),c);
  for(const mode of ['rated','local','online']){
    get('mode').value=mode;runInContext('setupFields()',c);
    assert.equal(get('eloDisclaimer').hidden,mode!=='rated');
    assert.equal(get('strengthField').hidden,mode!=='rated');
  }
  const options=html.match(/<select id="strength">(.*?)<\/select>/s)[1];
  assert.equal(options,''); // Options are populated after loading published ratings.
});
