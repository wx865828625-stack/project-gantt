import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const dataSource = readFileSync(new URL('../all-vehicle-project-data.js', import.meta.url), 'utf8');
const context = {window:{}};
vm.createContext(context);
vm.runInContext(dataSource, context);
const project = context.window.FLOWPLAN_ALL_VEHICLE_PROJECT;
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('all-vehicle project is private and covers the full plan window', () => {
  assert.equal(project.id, 'P-ALL-VEHICLE-PLAN');
  assert.equal(project.name, '全车型项目计划');
  assert.equal(project.visibility, 'private');
  assert.equal(project.start, '2024-12-01');
  assert.equal(project.end, '2029-02-28');
});

test('all-vehicle project contains 14 vehicle groups and 79 versions', () => {
  const groups = project.tasks.filter(task => task.level === 0 && task.type === 'summary');
  const versions = project.tasks.filter(task => task.level === 1 && task.type === 'task');
  assert.equal(groups.length, 14);
  assert.equal(versions.length, 79);
  assert.equal(project.tasks.length, 93);
  assert.equal(new Set(project.tasks.map(task => task.id)).size, project.tasks.length);
});

test('all-vehicle tasks retain valid dates and three-level-safe hierarchy', () => {
  project.tasks.forEach((task, index) => {
    assert.match(task.start, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(task.end, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(task.start <= task.end, `${task.name} must start before it ends`);
    assert.ok(task.level >= 0 && task.level <= 2);
    assert.ok(task.level <= (index ? project.tasks[index - 1].level + 1 : 0));
  });
});

test('version rows preserve source milestones and the app seeds the project for existing users', () => {
  const versions = project.tasks.filter(task => task.level === 1);
  assert.ok(versions.every(task => task.notes.includes('里程碑：')));
  assert.ok(versions.every(task => task.notes.includes('原表记录：')));
  assert.match(html, /<script src="all-vehicle-project-data\.js"><\/script>/);
  assert.match(html, /projects\.some\(project => project\.id === allVehicleProject\.id\)/);
});
