import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('  function planTaskLevelChange(');
const end = html.indexOf('\n  const exportFileName', start);
assert.ok(start >= 0 && end > start, 'Task hierarchy operations must exist');
const operations = html.slice(start, end);
const task = (id,level) => ({id,name:id,level,collapsed:false,deps:['reference'],keyDeliverable:`${id} deliverable`,owner:'Owner',start:'2027-01-01',end:'2027-01-31'});
const outline = rows => rows.map(([id,level]) => task(id,level));
const rows = tasks => tasks.map(({id,level}) => [id,level]);
const parents = tasks => {
  const stack = [], result = new Map();
  for (const item of tasks) {
    while (stack.length && stack.at(-1).level >= item.level) stack.pop();
    result.set(item.id, stack.at(-1)?.id || null);
    stack.push(item);
  }
  return result;
};
const run = (tasks,selected,delta) => {
  const snapshots = [], messages = [];
  const context = {tasks:structuredClone(tasks),selectedTaskIds:new Set(selected),
    snapshot:() => snapshots.push(structuredClone(context.tasks)),
    save:() => {},renderAll:() => {},toast:(message,type) => messages.push({message,type})};
  const taskArray = context.tasks, taskReferences = [...context.tasks];
  vm.createContext(context);
  vm.runInContext(operations, context);
  vm.runInContext(`changeLevel(${delta})`, context);
  assert.equal(context.tasks,taskArray,'Hierarchy changes must keep the task array');
  assert.equal(context.tasks.length,taskReferences.length);
  context.tasks.forEach((item,index) => assert.equal(item,taskReferences[index],'Every task must keep its original row and identity'));
  return {tasks:context.tasks,snapshots,messages};
};

test('outdent a parent and its children once without reordering any rows', () => {
  const original = outline([['R',0],['A',1],['A1',2],['A2',2],['B',1],['C',0]]);
  const result = run(original,['A','A1'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['A',0],['A1',1],['A2',1],['B',1],['C',0]]);
  assert.deepEqual(result.snapshots,[original]);
  assert.equal(parents(result.tasks).get('A1'),'A');
  assert.equal(parents(result.tasks).get('A2'),'A');
  assert.equal(parents(result.tasks).get('B'),'A');
});

test('outdent a leaf between siblings in place', () => {
  const original = outline([['R',0],['P',1],['A',2],['B',2],['C',2],['Q',1]]);
  const result = run(original,['B'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['P',1],['A',2],['B',1],['C',2],['Q',1]]);
  assert.equal(parents(result.tasks).get('A'),'P');
  assert.equal(parents(result.tasks).get('C'),'B');
});

test('outdent consecutive siblings in their original order', () => {
  const original = outline([['R',0],['P',1],['A',2],['B',2],['C',2],['Q',1]]);
  const result = run(original,['B','A'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['P',1],['A',1],['B',1],['C',2],['Q',1]]);
});

test('outdent noncontiguous siblings without moving or changing the levels of other rows', () => {
  const original = outline([['R',0],['P',1],['A',2],['B',2],['C',2],['D',2],['Q',1]]);
  const result = run(original,['A','C'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['P',1],['A',1],['B',2],['C',1],['D',2],['Q',1]]);
  assert.equal(parents(result.tasks).get('B'),'A');
  assert.equal(parents(result.tasks).get('D'),'C');
});

test('indent consecutive selected siblings under the same preceding unselected sibling', () => {
  const original = outline([['A',0],['A1',1],['B',0],['B1',1],['C',0],['C1',1],['D',0]]);
  const result = run(original,['B','B1','C'], 1);
  assert.deepEqual(rows(result.tasks),[['A',0],['A1',1],['B',1],['B1',2],['C',1],['C1',2],['D',0]]);
  assert.equal(parents(result.tasks).get('B'),'A');
  assert.equal(parents(result.tasks).get('C'),'A');
  assert.equal(result.snapshots.length,1);
});

test('indent disjoint selections using each original preceding sibling', () => {
  const original = outline([['R',0],['A',1],['B',1],['C',1],['D',1],['E',0]]);
  const result = run(original,['B','D'], 1);
  assert.deepEqual(rows(result.tasks),[['R',0],['A',1],['B',2],['C',1],['D',2],['E',0]]);
  assert.equal(parents(result.tasks).get('B'),'A');
  assert.equal(parents(result.tasks).get('D'),'C');
});

test('outdent selections from several parents without reordering any branches', () => {
  const original = outline([['R',0],['P',1],['A',2],['B',2],['Q',1],['C',2],['D',2],['S',0]]);
  const result = run(original,['A','C'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['P',1],['A',1],['B',2],['Q',1],['C',1],['D',2],['S',0]]);
});

test('collapsed children move with their selected parent', () => {
  const original = outline([['R',0],['P',1],['A',2],['Q',1]]);
  original[1].collapsed = true;
  const result = run(original,['P'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['P',0],['A',1],['Q',1]]);
  assert.equal(result.tasks.find(task => task.id === 'P').collapsed,true);
});

test('new parent is expanded so indented selections stay visible', () => {
  const original = outline([['A',0],['B',0],['C',0]]);
  original[0].collapsed = true;
  assert.equal(run(original,['B'],1).tasks[0].collapsed,false);
});

test('hidden selected descendants expand their prospective ancestors on outdent', () => {
  const original = outline([['R',0],['P',1],['A',2],['B',2],['Q',1]]);
  original[0].collapsed = true;
  original[1].collapsed = true;
  const result = run(original,['B'], -1);
  assert.deepEqual(rows(result.tasks),[['R',0],['P',1],['A',2],['B',1],['Q',1]]);
  assert.equal(result.tasks[0].collapsed,false);
  assert.equal(result.tasks[1].collapsed,true);
});

for (const [name,original,selected,delta] of [
  ['a top-level selection cannot outdent',outline([['R',0],['A',1],['B',1]]),['R','B'],-1],
  ['depth limit rejects the whole batch',outline([['R',0],['A',1],['B',1],['C',2],['D',1]]),['B','D'],1],
  ['a first sibling cannot indent',outline([['R',0],['A',1],['B',1],['C',1]]),['A','C'],1],
  ['a missing parent rejects the whole batch',outline([['R',0],['A',2],['B',2],['C',0]]),['C'],1],
  ['empty selection does not change tasks',outline([['R',0],['A',1]]),[],1]
]) {
  test(name, () => {
    const result = run(original,selected,delta);
    assert.deepEqual(result.tasks,original);
    assert.equal(result.snapshots.length,0);
    assert.equal(result.messages[0].type,'warn');
  });
}

test('randomized operations preserve exact row order, task content and valid levels', () => {
  let state = 51413;
  const random = limit => { state = (state * 1664525 + 1013904223) >>> 0; return state % limit; };
  for (let trial = 0; trial < 300; trial++) {
    const original = [];
    for (let index = 0; index < 20; index++) original.push(task(`T${index}`,index ? random(Math.min(2, original.at(-1).level + 1) + 1) : 0));
    const selected = new Set(original.filter(() => random(4) === 0).map(task => task.id));
    const delta = trial % 2 ? 1 : -1;
    const result = run(original,[...selected],delta);
    if (!result.snapshots.length) {
      assert.deepEqual(result.tasks,original);
      continue;
    }
    const beforeParents = parents(original), afterParents = parents(result.tasks);
    const affected = item => {
      for (let id = item.id; id; id = beforeParents.get(id)) if (selected.has(id)) return true;
      return false;
    };
    assert.equal(result.tasks.length,original.length);
    assert.equal(new Set(result.tasks.map(task => task.id)).size,original.length);
    assert.deepEqual(result.tasks.map(task => task.id),original.map(task => task.id));
    result.tasks.forEach(item => {
      const before = original.find(task => task.id === item.id);
      assert.equal(item.level,before.level + (affected(item) ? delta : 0));
      assert.ok(item.level >= 0 && item.level <= 2);
      for (const key of ['name','deps','owner','start','end','keyDeliverable']) assert.deepEqual(item[key],before[key]);
      const selectedRoot = selected.has(item.id) && ![...selected].some(id => {
        for (let parent = beforeParents.get(item.id); parent; parent = beforeParents.get(parent)) if (id === parent) return true;
        return false;
      });
      if (affected(item) && !selectedRoot) assert.equal(afterParents.get(item.id),beforeParents.get(item.id),'Descendants must keep their selected branch structure');
    });
    result.tasks.forEach((item,index) => assert.ok(item.level <= (index ? result.tasks[index - 1].level + 1 : 0)));
  }
});
