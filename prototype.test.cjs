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
  querySelector(selector) {
    const [prefix, ...name] = selector;
    const value = name.join('');
    return this.children.find(child => prefix === '#'
      ? child.id === value
      : child.className?.split(' ').includes(value)) ?? null;
  }
  focus() {}
}

const script = readFileSync('index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];

function launch(storage = new Map()) {
  const nodes = new Map(['screen', 'status', 'nav', 'home', 'header']
    .map(id => [id, new Element()]));
  const classes = new Set();
  const browser = vm.createContext({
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
  vm.runInContext(script, browser);
  const screen = nodes.get('screen');
  const find = label => screen.children.find(element => element.textContent === label);
  return {
    find,
    dropRadio: () => vm.runInContext('radioAdapter.setConnected(false)', browser),
    click: label => find(label).click(),
    home: () => nodes.get('home').click(),
    status: () => nodes.get('status').textContent,
    input: (id = 'contact-names') => screen.children.find(element => element.id === id)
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

test('reconnecting preserves a typed message and allows retry', () => {
  const app = launch();
  app.click('My radio');
  app.click('Simulate disconnection');
  app.home();
  app.click('Send a message');
  app.click('Jamie');
  app.click('Type a message');
  app.input('message-text').value = 'I’m on my way';
  app.click('Send message');
  app.click('Reconnect demo radio');
  assert.equal(app.input('message-text').value, 'I’m on my way');
  app.click('Send message');
  assert.ok(app.find('Sent to your demo radio'));
  assert.ok(app.find('I’m on my way'));
});

test('a radio drop while composing requires an explicit retry and creates one reply', () => {
  const app = launch();
  app.click('Send a message');
  app.click('Jamie');
  app.click('Type a message');
  app.input('message-text').value = 'Checking in';
  app.dropRadio();
  app.click('Send message');
  assert.match(app.status(), /disconnected/);
  assert.equal(app.find('Sent to your demo radio'), undefined);
  app.click('Reconnect demo radio');
  assert.equal(app.input('message-text').value, 'Checking in');
  assert.equal(app.find('Sent to your demo radio'), undefined);
  app.click('Send message');
  app.click('Read demo reply');
  app.home();
  assert.equal(app.find('Read messages').children[0].textContent, '1 unread reply');
});
