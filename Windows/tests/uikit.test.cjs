'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

async function setup(options = {}) {
  const { createUIKit } = await import('../src/arm64/UIKit.mjs')
  const objects = new Map()
  const cStrings = new Map([
    [100, 'Tap'],
    [200, 'Done'],
  ])
  const alloc = (className, data) => {
    const ptr = 0x100000000 + objects.size * 16
    objects.set(ptr, { className, ...data })
    return ptr
  }
  const get = (ptr) => objects.get(ptr) || null
  const application = alloc('UIApplication')
  const ui = createUIKit({
    alloc,
    get,
    string: (ptr) => get(ptr).value,
    readString: (ptr) => cStrings.get(ptr),
    application,
    ...options,
  })
  const call = (id, sel, args, fp) => ui.send(id, get(id).className, sel, args, fp, false)
  const factory = (className, sel, args, fp) => ui.send(0, className, sel, args, fp, true)
  const view = (kind, frame) => call(alloc(kind), 'initWithFrame:', [], frame)
  const screen = factory('UIScreen', 'mainScreen')
  const bounds = call(screen, 'bounds')
  const window = view('UIWindow', bounds)
  const controller = call(alloc('UIViewController'), 'init')
  const root = view('UIView', bounds)
  call(controller, 'setView:', [root])
  call(window, 'setRootViewController:', [controller])
  return { ui, call, factory, alloc, get, view, window, controller, root, bounds, application }
}

test('UIKit uses floating-point frames, composes positions and emits plain data', async () => {
  const { ui, call, factory, view, window, controller, root, bounds, application } = await setup()
  assert.deepEqual(bounds, [0, 0, 393, 852])
  assert.deepEqual(ui.scene().nodes, [])
  assert.equal(call(controller, 'view'), root)
  assert.equal(factory('UIApplication', 'sharedApplication'), application)
  call(window, 'makeKeyAndVisible')
  assert.equal(call(application, 'keyWindow'), window)
  const panel = view('UIView', [24, 180.5, 280, 120])
  const label = view('UILabel', [4, 15, 100, 50])
  const color = factory('UIColor', 'colorWithRed:green:blue:alpha:', [], [0.1, 0.5, 1, 1])
  call(panel, 'setBackgroundColor:', [color])
  call(call(panel, 'layer'), 'setCornerRadius:', [], [18])
  call(label, 'setTextColor:', [factory('UIColor', 'whiteColor')])
  call(label, 'setText:', [factory('NSString', 'stringWithUTF8String:', [100])])
  call(label, 'setFont:', [factory('UIFont', 'systemFontOfSize:', [], [21])])
  call(label, 'setTextAlignment:', [2])
  call(panel, 'addSubview:', [label])
  call(root, 'addSubview:', [panel])
  const { nodes } = ui.scene()
  assert.deepEqual(
    nodes.map((n) => n.id),
    [window, root, panel, label],
  )
  assert.equal(nodes[2].background, 'rgb(26, 128, 255)')
  assert.equal(nodes[2].radius, 18)
  assert.deepEqual(nodes[3], {
    id: label,
    type: 'label',
    x: 28,
    y: 195.5,
    width: 100,
    height: 50,
    background: 'rgba(0, 0, 0, 0)',
    text: 'Tap',
    color: 'rgb(255, 255, 255)',
    fontSize: 21,
    bold: false,
    align: 'right',
  })
  call(root, 'addSubview:', [label])
  assert.equal(ui.scene().nodes[3].x, 4)
  assert.equal(call(label, 'superview'), root)
  call(window, 'setRootViewController:', [0])
  assert.deepEqual(
    ui.scene().nodes.map((n) => n.id),
    [window],
  )
})

test('button targets preserve 64-bit pointers and ignore hidden, disabled and detached controls', async () => {
  const { ui, call, factory, alloc, window, root } = await setup()
  call(window, 'makeKeyAndVisible')
  const control = factory('UIButton', 'buttonWithType:', [1])
  const delegate = alloc('AppDelegate')
  const selector = 0x100001111
  call(control, 'setFrame:', [], [20, 200, 240, 44])
  call(control, 'setTitle:forState:', [factory('NSString', 'stringWithUTF8String:', [100]), 0])
  call(control, 'setTitle:forState:', [factory('NSString', 'stringWithUTF8String:', [200]), 2])
  call(control, 'setTitleColor:forState:', [factory('UIColor', 'blackColor'), 0])
  call(call(control, 'titleLabel'), 'setFont:', [factory('UIFont', 'boldSystemFontOfSize:', [], [20])])
  call(control, 'addTarget:action:forControlEvents:', [delegate, selector, 64])
  const action = { target: delegate, selector, sender: control }
  assert.equal(ui.tap(control), null)
  call(root, 'addSubview:', [control])
  assert.deepEqual(ui.tap(control), action)
  const node = ui.scene().nodes.at(-1)
  assert.equal(node.text, 'Tap')
  assert.equal(node.color, 'rgb(0, 0, 0)')
  assert.equal(node.bold, true)
  assert.equal(node.fontSize, 20)
  call(control, 'setEnabled:', [0])
  assert.equal(ui.scene().nodes.at(-1).text, 'Done')
  assert.equal(ui.tap(control), null)
  call(control, 'setEnabled:', [1])
  call(root, 'setHidden:', [1])
  assert.equal(ui.tap(control), null)
  assert.equal(ui.scene().nodes.length, 1)
  call(root, 'setHidden:', [0])
  assert.deepEqual(ui.tap(control), action)
  call(control, 'removeFromSuperview')
  assert.equal(ui.tap(control), null)
  assert.equal(ui.tap(root), null)
})

test('unsupported classes and methods fail closed, invalid graphs and coordinates are rejected', async () => {
  const { ui, call, view, factory, root, window } = await setup()
  assert.equal(factory('Unknown', 'buttonWithType:', [1]), undefined)
  assert.equal(call(root, 'notAMethod'), undefined)
  assert.equal(factory('UIColor', 'constructor'), undefined)
  assert.equal(ui.tap(-1), null)
  assert.throws(() => view('UIView', [0, 0, Infinity, 3]), /Invalid UIKit number/)
  assert.throws(() => call(root, 'addSubview:', [window]), /hierarchy/)
  assert.throws(() => call(root, 'addSubview:', [1234]), /Invalid UIKit object/)
})

test('a single defaults instance stores only scalars, readable from a fresh machine', async () => {
  const defaults = new Map()
  const { factory, call, alloc, get, application } = await setup({ defaults })
  const store = factory('NSUserDefaults', 'standardUserDefaults')
  assert.equal(factory('NSUserDefaults', 'standardUserDefaults'), store)
  const text = (value) => alloc('NSString', { value })
  const name = text('name'),
    score = text('score'),
    flag = text('flag'),
    precision = text('precision')
  const count = text('__proto__')
  assert.equal(call(store, 'integerForKey:', [score]), 0)
  assert.equal(call(store, 'objectForKey:', [name]), 0)
  assert.deepEqual(call(store, 'doubleForKey:', [precision]), [0])
  call(store, 'setObject:forKey:', [text('Grace'), name])
  call(store, 'setBool:forKey:', [1, flag])
  call(store, 'setInteger:forKey:', [-7, score])
  call(store, 'setDouble:forKey:', [precision, 999], [0.75])
  call(store, 'setObject:forKey:', [factory('NSNumber', 'numberWithInt:', [15]), count])
  assert.equal(call(store, 'synchronize'), 1)
  assert.equal(call(store, 'integerForKey:', [count]), 15)
  assert.equal(call(store, 'boolForKey:', [flag]), 1)
  assert.equal(call(store, 'integerForKey:', [score]), -7)
  assert.deepEqual(call(store, 'doubleForKey:', [precision]), [0.75])
  assert.equal(get(call(store, 'stringForKey:', [name])).value, 'Grace')
  assert.equal(call(call(store, 'objectForKey:', [flag]), 'boolValue'), 1)
  assert.deepEqual(call(call(store, 'objectForKey:', [precision]), 'doubleValue'), [0.75])
  assert.equal(get(call(store, 'stringForKey:', [score])).value, '-7')
  assert.deepEqual(
    [...defaults],
    [
      ['name', 'Grace'],
      ['flag', true],
      ['score', -7],
      ['precision', 0.75],
      ['__proto__', 15],
    ],
  )
  const reopened = await setup({ defaults: new Map(defaults) })
  const other = reopened.factory('NSUserDefaults', 'standardUserDefaults')
  assert.equal(reopened.call(other, 'integerForKey:', [reopened.alloc('NSString', { value: 'score' })]), -7)
  call(store, 'setObject:forKey:', [0, name])
  call(store, 'removeObjectForKey:', [flag])
  assert.equal(call(store, 'stringForKey:', [name]), 0)
  assert.equal(call(store, 'boolForKey:', [flag]), 0)
  const delegate = alloc('Delegate')
  call(application, 'setDelegate:', [delegate])
  assert.equal(call(application, 'delegate'), delegate)
  call(application, 'setDelegate:', [0])
  assert.equal(call(application, 'delegate'), 0)
})

test('defaults enforce limits on restore and write without changing valid entries', async () => {
  for (const defaults of [{}, new Map([['x', {}]]), new Map([['x', Infinity]]), new Map([[1, 'value']])]) {
    await assert.rejects(setup({ defaults }), /preferences/)
  }
  const defaults = new Map()
  const { factory, call, alloc } = await setup({ defaults })
  const text = (value) => alloc('NSString', { value })
  const store = factory('NSUserDefaults', 'standardUserDefaults')
  const key = text('k'.repeat(128))
  const set = (id, val) => call(store, 'setObject:forKey:', [val, id])
  set(key, text('a'.repeat(1024)))
  assert.throws(() => set(key, text('a'.repeat(1025))), /preferences value/)
  assert.throws(() => set(text('x'.repeat(129)), text('ok')), /preferences key/)
  assert.throws(() => set(text(''), text('ok')), /preferences key/)
  assert.throws(() => set(key, alloc('UIView')), /Preferences/)
  assert.throws(() => call(store, 'setDouble:forKey:', [key], [NaN]), /preferences/)
  assert.throws(() => call(store, 'setInteger:forKey:', [Number.MAX_VALUE, key]), /integer range/)
  assert.equal(defaults.size, 1)
  assert.equal(defaults.get('k'.repeat(128)).length, 1024)
  for (let i = 1; i < 128; i++) set(text(String(i)), text('value'))
  assert.throws(() => set(text('extra'), text('new')), /Too many/)
  set(key, text('updated'))
  assert.equal(defaults.size, 128)
  assert.equal(defaults.get('k'.repeat(128)), 'updated')
  defaults.set('extra', 1)
  await assert.rejects(setup({ defaults }), /preferences store/)
})

test('image views expose only approved resource indices and keep their frames on image changes', async () => {
  const images = new Map([
    ['avatar', { index: 0, width: 48, height: 40 }],
    ['logo', { index: 1, width: 96, height: 80 }],
    ['invalid', { index: -1, width: 1, height: 1 }],
    ['../file', { index: 7, width: 16, height: 16 }],
  ])
  const { ui, factory, alloc, call, window, root } = await setup({ images })
  const named = (value) => factory('UIImage', 'imageNamed:', [alloc('NSString', { value })])
  const first = named('Avatar.png')
  assert.ok(first)
  assert.equal(named('avatar'), first)
  assert.equal(named('unknown'), 0)
  assert.equal(named('invalid'), 0)
  assert.equal(named('../file'), 0)
  assert.deepEqual(call(first, 'size'), [48, 40])
  const img = call(alloc('UIImageView'), 'initWithImage:', [first])
  call(window, 'makeKeyAndVisible')
  call(root, 'addSubview:', [img])
  assert.deepEqual(call(img, 'frame'), [0, 0, 48, 40])
  assert.equal(call(img, 'image'), first)
  assert.equal(ui.scene().nodes.at(-1).imageIndex, 0)
  assert.equal(ui.scene().nodes.at(-1).imageMode, 0)
  call(img, 'setContentMode:', [2])
  call(img, 'setImage:', [named('logo')])
  assert.equal(call(img, 'contentMode'), 2)
  assert.equal(ui.scene().nodes.at(-1).imageIndex, 1)
  assert.equal(ui.scene().nodes.at(-1).imageMode, 2)
  assert.deepEqual(call(img, 'frame'), [0, 0, 48, 40])
  assert.throws(() => call(img, 'setImage:', [root]), /Invalid image/)
  call(img, 'setImage:', [0])
  assert.equal(ui.scene().nodes.at(-1).imageIndex, undefined)
})
