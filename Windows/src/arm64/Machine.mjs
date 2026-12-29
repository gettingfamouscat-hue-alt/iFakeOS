import makeCPU from '@alexaltea/unicorn-js/aarch64'
import { createUIKit } from './UIKit.mjs'

// Private guest addresses below the linked executable at 4 GiB. No host
// pointers or Windows services are exposed to the guest.
const BRIDGE = 0x21000000,
  HEAP = 0x30000000,
  STACK = 0x40000000
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const fail = (message) => {
  throw new Error(message)
}
const checked = (n, limit = 1048576) => {
  if (!Number.isSafeInteger(n) || n < 0 || n > limit) fail('This app exceeded a runtime limit.')
  return n
}
const round = (n) => Math.ceil(n / 16) * 16
export async function createMachine({ binary, image, defaults = new Map(), images = new Map() }) {
  const uc = await makeCPU()
  const cpu = new uc.Unicorn(uc.ARCH_ARM64, uc.MODE_ARM)
  try {
    return initialize(uc, cpu, image, binary, defaults, images)
  } catch (error) {
    cpu.close()
    throw error
  }
}
function initialize(uc, cpu, image, binary, defaults, images) {
  const xReg = Array.from({ length: 31 }, (_, i) => uc['ARM64_REG_X' + i])
  const dReg = Array.from({ length: 8 }, (_, i) => uc['ARM64_REG_D' + i])
  const x = (i) => Number(cpu.reg_read_i64(xReg[i]))
  const set = (i, n) => cpu.reg_write_i64(xReg[i], n)
  const read = (addr, len) => cpu.mem_read(addr, checked(len))
  const view = (addr, len) => new DataView(read(addr, len).buffer)
  const ptr = (addr) => Number(view(addr, 8).getBigUint64(0, true))
  const u32 = (addr) => view(addr, 4).getUint32(0, true)
  const relative = (addr) => addr + view(addr, 4).getInt32(0, true)
  const write = (addr, n) => cpu.mem_write(addr, new Uint8Array(new BigUint64Array([BigInt(n)]).buffer))
  const readString = (addr) => {
    if (!addr) return ''
    let bytes = []
    while (bytes.length < 8192) {
      const block = read(addr, Math.min(128, 4096 - (addr % 4096)))
      const end = block.indexOf(0)
      if (end >= 0) return decoder.decode(new Uint8Array([...bytes, ...block.subarray(0, end)]))
      bytes.push(...block)
      addr += block.length
    }
    fail('An app string is too long.')
  }
  let cursor = HEAP
  const allocate = (len) => {
    const addr = cursor
    cursor += round(Math.max(1, checked(len)))
    if (cursor > HEAP + 0x1000000) fail('The app ran out of emulated memory.')
    return addr
  }
  const cstr = (s) => {
    const bytes = encoder.encode(s)
    const addr = allocate(bytes.length + 1)
    if (bytes.length) cpu.mem_write(addr, bytes)
    return addr
  }
  cpu.mem_map(BRIDGE, 0x100000, 7)
  cpu.mem_map(HEAP, 0x1000000, 3)
  cpu.mem_map(STACK, 0x200000, 3)
  for (const seg of image.segments) {
    cpu.mem_map(seg.vm, seg.size, seg.prot)
    if (seg.fileSize) cpu.mem_write(seg.vm, binary.subarray(seg.offset, seg.offset + seg.fileSize))
  }
  for (const { address, value } of image.rebases) write(address, value)

  const objects = new Map(),
    classes = new Map(),
    classAt = new Map(),
    symbols = new Map()
  const functions = []
  // Each imported function branches to one emulation stop point. The worker
  // handles the call and resumes at the guest's link register (or a guest IMP).
  function thunk(name) {
    const index = functions.push(name) - 1
    const address = BRIDGE + 8 + index * 8
    const disp = (BRIDGE - address - 4) / 4
    const code = new Uint32Array([0xd2800010 + (index << 5), 0x14000000 | (disp & 0x3ffffff)])
    cpu.mem_write(address, new Uint8Array(code.buffer))
    return address
  }
  const returned = thunk('return')
  const hostClass = (name) => {
    if (classes.has(name)) return classes.get(name)
    const cls = { name, address: allocate(128), host: true }
    classes.set(name, cls)
    classAt.set(cls.address, cls)
    write(cls.address, cls.address)
    return cls
  }
  const resolve = (name) => {
    if (!symbols.has(name)) {
      const cls = /^_OBJC_(?:META)?CLASS_\$_(.+)$/.exec(name)
      const data = [
        '___stack_chk_guard',
        '__objc_empty_cache',
        '_CGRectZero',
        '_CGPointZero',
        '_CGSizeZero',
        '_UIEdgeInsetsZero',
        '__NSConcreteGlobalBlock',
      ]
      const address = cls
        ? hostClass(cls[1]).address
        : name === '___CFConstantStringClassReference'
          ? hostClass('NSString').address
          : data.includes(name)
            ? allocate(128)
            : thunk(name)
      symbols.set(name, address)
    }
    return symbols.get(name)
  }
  for (const { name, address, addend } of image.bindings) write(address, resolve(name) + addend)
  cpu.mem_protect(BRIDGE, 0x100000, 5)

  function methods(base) {
    const result = new Map()
    if (!base) return result
    const flags = u32(base),
      count = checked(u32(base + 4), 2048)
    const stride = flags & 0xfffc,
      compact = (flags & 0x80000000) !== 0
    if (stride !== (compact ? 12 : 24)) fail('Unsupported method table.')
    for (let i = 0; i < count; i++) {
      const p = base + 8 + i * stride
      const name = compact ? (flags & 0x40000000 ? relative(p) : ptr(relative(p))) : ptr(p)
      const imp = compact ? relative(p + 8) : ptr(p + 16)
      result.set(readString(name), imp)
    }
    return result
  }
  const ro = (address) => Math.floor(ptr(address + 32) / 8) * 8
  for (const section of image.sections) {
    if (section.name === '__objc_classlist') {
      checked(section.size, 8 * 512)
      for (let p = section.vm; p < section.vm + section.size; p += 8) {
        const address = ptr(p),
          data = ro(address),
          name = readString(ptr(data + 24)),
          meta = ro(ptr(address))
        const cls = {
          name,
          address,
          parent: ptr(address + 8),
          size: checked(u32(data + 8), 65536),
          methods: methods(ptr(data + 32)),
          statics: methods(ptr(meta + 32)),
        }
        classes.set(name, cls)
        classAt.set(address, cls)
      }
    } else if (section.name === '__cfstring') {
      checked(section.size, 32 * 4096)
      for (let p = section.vm; p + 32 <= section.vm + section.size; p += 32) {
        const wide = !!(u32(p + 8) & 16),
          len = checked(ptr(p + 24), 8192)
        const bytes = len ? read(ptr(p + 16), len * (wide ? 2 : 1)) : new Uint8Array()
        const value = new TextDecoder(wide ? 'utf-16le' : 'utf-8').decode(bytes)
        objects.set(p, { className: 'NSString', value })
      }
    }
  }
  const alloc = (className, data = {}) => {
    if (objects.size >= 8192) fail('Too many objects in this app.')
    const cls = hostClass(className),
      id = allocate(Math.max(cls.size || 0, 256))
    write(id, cls.address)
    objects.set(id, { ...data, className })
    return id
  }
  const get = (p) => objects.get(p) || null
  const string = (p) => get(p)?.value ?? ''
  const ns = (value) => alloc('NSString', { value })
  const application = alloc('UIApplication')
  const ui = createUIKit({ alloc, get, string, readString, application, defaults, images })
  const pending = []
  const classOf = (id) => classAt.get(id) || classes.get(get(id)?.className)
  function lookup(cls, selector, isClass) {
    for (let depth = 0; cls && depth < 48; depth++) {
      if (cls.host) return { type: cls.name }
      const imp = (isClass ? cls.statics : cls.methods).get(selector)
      if (imp) return { imp }
      cls = classAt.get(cls.parent)
    }
    return { type: 'NSObject' }
  }
  const presented = new Set()
  function message(symbol) {
    let receiver = x(0),
      cls = classOf(receiver)
    const forced = symbol.indexOf('$')
    if (forced >= 0) set(1, cstr(symbol.slice(forced + 1)))
    if (symbol.startsWith('_objc_msgSendSuper')) {
      cls = classAt.get(ptr(receiver + 8))
      if (symbol.endsWith('Super2')) cls = classAt.get(cls?.parent)
      receiver = ptr(receiver)
      set(0, receiver)
    }
    if (!receiver) {
      set(0, 0)
      cpu.reg_write_double(dReg[0], 0)
      return x(30)
    }
    const selector = readString(x(1))
    if (!cls) fail('The app requested an unsupported Objective-C object.')
    const isClass = classAt.has(receiver)
    const { imp, type } = lookup(cls, selector, isClass)
    if (imp) return imp
    const args = [2, 3, 4, 5, 6, 7].map(x)
    const fp = dReg.map((r) => cpu.reg_read_double(r))
    let value
    switch (selector) {
      case 'alloc':
      case 'allocWithZone:':
      case 'new':
        value = alloc(cls.name)
        break
      case 'class':
        value = cls.address
        break
      case 'self':
      case 'retain':
      case 'autorelease':
      case 'copy':
      case 'copyWithZone:':
        value = receiver
        break
      case 'release':
      case 'drain':
      case 'dealloc':
        value = 0
        break
      case 'isEqual:':
        value = Number(receiver === args[0])
        break
      case 'isKindOfClass:':
        value = Number(cls.address === args[0] || classAt.get(args[0])?.name === type)
        break
      case 'respondsToSelector:':
        value = Number(!!lookup(cls, readString(args[0]), isClass).imp)
        break
      case 'UTF8String':
        value = cstr(string(receiver))
        break
      default:
        value = ui.send(receiver, type, selector, args, fp, isClass)
        if (value === undefined) fail('Unsupported iOS call: ' + type + ' ' + selector.slice(0, 85))
    }
    if (selector === 'setRootViewController:' && args[0] && !presented.has(args[0])) {
      presented.add(args[0])
      pending.push([args[0], 'viewDidLoad'], [args[0], 'viewWillAppear:', 0], [args[0], 'viewDidAppear:', 0])
    }
    if (Array.isArray(value)) value.forEach((n, i) => cpu.reg_write_double(dReg[i], n))
    else set(0, value)
    return x(30)
  }
  function api(name) {
    const a = x(0),
      b = x(1),
      c = x(2)
    switch (name) {
      case '_objc_autoreleasePoolPush':
        return 1
      case '_objc_autoreleasePoolPop':
      case '_objc_release':
      case '_free':
        return 0
      case '_objc_storeStrong':
        write(a, b)
        return 0
      case '_objc_alloc':
      case '_objc_alloc_init':
      case '_objc_opt_new': {
        const cls = classAt.get(a)
        if (!cls) fail('Unknown Objective-C class.')
        const value = alloc(cls.name)
        if (name !== '_objc_alloc')
          ui.send(value, lookup(cls, 'init', false).type || 'NSObject', 'init', [], [], false)
        return value
      }
      case '_object_getClass':
      case '_objc_opt_class':
        return classOf(a)?.address || 0
      case '_objc_opt_isKindOfClass':
        return Number(classOf(a)?.address === b)
      case '_objc_opt_respondsToSelector':
        return Number(!!lookup(classOf(a), readString(b), false).imp)
      case '_sel_getName':
      case '_sel_registerName':
        return a
      case '_NSStringFromClass':
        return ns(classAt.get(a)?.name || '')
      case '_NSStringFromSelector':
        return ns(readString(a))
      case '_NSSelectorFromString':
        return cstr(string(a))
      case '_NSClassFromString':
        return classes.get(string(a))?.address || 0
      case '_objc_getClass':
      case '_objc_lookUpClass':
        return classes.get(readString(a))?.address || 0
      case '_malloc':
        return allocate(a)
      case '_calloc':
        return allocate(a * b)
      case '_memcpy':
      case '_memmove':
        if (c) cpu.mem_write(a, read(b, c))
        return a
      case '_memset':
        if (c) cpu.mem_write(a, new Uint8Array(checked(c)).fill(b))
        return a
      case '_strlen':
        return encoder.encode(readString(a)).length
      case '_strcmp':
        return Math.sign(readString(a).localeCompare(readString(b)))
      case '_snprintf': {
        const format = readString(c)
        if (/%(?![diu%])/.test(format)) fail('Unsupported number format.')
        let sp = Number(cpu.reg_read_i64(uc.ARM64_REG_SP))
        const text = format.replace(/%[diu%]/g, (s) => {
          if (s === '%%') return '%'
          const n = u32(sp)
          sp += 8
          return String(s === '%u' ? n : n | 0)
        })
        const bytes = encoder.encode(text)
        if (b) cpu.mem_write(a, new Uint8Array([...bytes.subarray(0, b - 1), 0]))
        return bytes.length
      }
      default:
        if (/^_objc_(?:retain|autorelease|claim|unsafeClaim|opt_self)/.test(name)) return a
        fail('This app uses an unsupported runtime function.')
    }
  }
  let delegate = 0,
    budget
  function run(pc, args) {
    cpu.reg_write_i64(uc.ARM64_REG_SP, STACK + 0x1fff00)
    set(30, returned)
    args.forEach((v, i) => set(i, v))
    while (--budget >= 0) {
      cpu.emu_start(pc, BRIDGE, 0, 150000)
      if (Number(cpu.reg_read_i64(uc.ARM64_REG_PC)) !== BRIDGE) fail('App code took too long.')
      const symbol = functions[x(16)]
      if (symbol === 'return') return
      if (!symbol) fail('Unknown application call.')
      if (symbol === '_UIApplicationMain') {
        if (delegate) fail('Unexpected second app launch.')
        const name = string(x(3))
        if (!classes.has(name)) fail('Unsupported app delegate.')
        delegate = alloc(name)
        get(application).delegate = delegate
        return
      }
      if (symbol.startsWith('_objc_msgSend')) pc = message(symbol)
      else {
        set(0, api(symbol))
        pc = x(30)
      }
    }
    fail('Too many calls in one frame.')
  }
  function invoke(target, selector, ...args) {
    const cls = classOf(target)
    const imp = lookup(cls, selector, false).imp
    if (!imp) return false
    run(imp, [target, cstr(selector), ...args])
    return true
  }
  function draw() {
    while (pending.length) invoke(...pending.shift())
    return ui.scene()
  }
  return {
    start() {
      budget = 12000
      const argv = allocate(16)
      write(argv, cstr('Application'))
      run(image.entry, [1, argv, 0, 0])
      if (!delegate) fail('The app closed before starting UIKit.')
      invoke(delegate, 'init')
      if (
        !invoke(delegate, 'application:didFinishLaunchingWithOptions:', application, 0) &&
        !invoke(delegate, 'applicationDidFinishLaunching:', application)
      )
        fail('Unsupported iOS app lifecycle.')
      invoke(delegate, 'applicationDidBecomeActive:', application)
      return draw()
    },
    tap(id) {
      budget = 5000
      const event = ui.tap(id)
      if (event && !invoke(event.target, readString(event.selector), event.sender, 0))
        fail('The app requires an unsupported button action.')
      return draw()
    },
    close() {
      cpu.close()
    },
  }
}
