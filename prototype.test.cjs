const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

class Element {
  children = [];
  textContent = '';
  value = '';
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(_, handler) { this.click = handler; }
  focus() {}
}

const script = readFileSync('index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];

function launch(storage = new Map()) {
  const nodes = new Map(['screen', 'status', 'nav', 'home', 'header']
    .map(id => [id, new Element()]));
  const classes = new Set();
  vm.runInNewContext(script, {
    document: {
      documentElement: { classList: {
        contains: name => classes.has(name),
        toggle(name, enabled = !classes.has(name)) {
          if (enabled) classes.add(name);
          else classes.delete(name);
          return enabled;
        }
      } },
      createElement: () => Object.assign(new Element(), { setAttribute() {} }),
      querySelector: selector => nodes.get(selector.replace(/^#/, ''))
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    }
  });
  const screen = nodes.get('screen');
  const find = label => screen.children.find(element => element.textContent === label);
  return {
    find,
    click: label => find(label).click(),
    home: () => nodes.get('home').click(),
    status: () => nodes.get('status').textContent,
    input: () => screen.children.find(element => element.id === 'contact-names')
  };
}

test('quick check-in receives a demo reply', () => {
  const app = launch();
  app.click('Send a message');
  app.click('Jamie');
  app.click('Send “I’m OK”');
  assert.ok(app.find('Sent to your demo radio'));
  app.click('Read demo reply');
  app.click('Jamie');
  assert.ok(app.find('From Jamie'));
});

test('a disconnected radio blocks sending', () => {
  const app = launch();
  app.click('My radio');
  app.click('Simulate disconnection');
  app.home();
  app.click('Send a message');
  app.click('Jamie');
  app.click('Send “I’m OK”');
  assert.equal(app.status(), 'Couldn’t send. Your radio is disconnected.');
});

test('configured contacts survive a reload', () => {
  const storage = new Map();
  const app = launch(storage);
  app.click('My radio');
  app.click('Set up contacts');
  app.input().value = 'Taylor';
  app.click('Save contacts');
  const reopened = launch(storage);
  reopened.click('Send a message');
  assert.ok(reopened.find('Taylor'));
});
