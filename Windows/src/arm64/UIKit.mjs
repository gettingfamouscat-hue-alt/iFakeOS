// Small, programmatic UIKit subset for the ARM64 worker. No guest pointer,
// selector or text is interpreted as JavaScript, a URL or a style declaration.
const WIDTH = 393
const HEIGHT = 852
const SCREEN = [0, 0, WIDTH, HEIGHT]
const MAX_DEPTH = 64
const MAX_NODES = 1024
const MAX_TEXT = 4096
const TAP_EVENTS = (1 << 6) | (1 << 13) // touchUpInside, primaryActionTriggered
const viewClasses = new Set(['UIView', 'UILabel', 'UIButton', 'UIControl', 'UIWindow', 'UIImageView'])
const stringClasses = new Set(['NSString', 'NSConstantString', '__NSCFConstantString', '__NSCFString'])
const swatches = new Map([
  ['blackColor', [0, 0, 0]],
  ['whiteColor', [255, 255, 255]],
  ['clearColor', [0, 0, 0, 0]],
  ['grayColor', [128, 128, 128]],
  ['lightGrayColor', [170, 170, 170]],
  ['darkGrayColor', [85, 85, 85]],
  ['redColor', [255, 0, 0]],
  ['blueColor', [0, 0, 255]],
  ['greenColor', [0, 255, 0]],
  ['yellowColor', [255, 255, 0]],
  ['orangeColor', [255, 128, 0]],
  ['purpleColor', [128, 0, 128]],
  ['magentaColor', [255, 0, 255]],
  ['cyanColor', [0, 255, 255]],
  ['brownColor', [153, 102, 51]],
  ['systemBlueColor', [0, 122, 255]],
  ['systemRedColor', [255, 59, 48]],
  ['systemGreenColor', [52, 199, 89]],
  ['systemOrangeColor', [255, 149, 0]],
  ['systemYellowColor', [255, 204, 0]],
  ['systemPinkColor', [255, 45, 85]],
  ['systemPurpleColor', [175, 82, 222]],
  ['systemTealColor', [48, 176, 199]],
  ['systemIndigoColor', [88, 86, 214]],
  ['labelColor', [0, 0, 0]],
  ['secondaryLabelColor', [60, 60, 67, 0.6]],
  ['systemBackgroundColor', [255, 255, 255]],
  ['secondarySystemBackgroundColor', [242, 242, 247]],
])

function clamp(n, max, min = 0) {
  if (!Number.isFinite(n)) throw new Error('Invalid UIKit number.')
  return Math.min(max, Math.max(min, n))
}
const point = (n) => clamp(n, 32768, -32768)
const rect = ([x, y, w, h]) => [point(x), point(y), clamp(w, 32768), clamp(h, 32768)]
const component = (n) => Math.round(clamp(n, 1) * 255)
const checked = (value) => {
  if (typeof value !== 'string' || value.length > MAX_TEXT) throw new Error('Unsupported string length.')
  return value
}

const MAX_KEYS = 128
function keyFor(value) {
  if (typeof value !== 'string' || !value.length || value.length > 128)
    throw new Error('Invalid preferences key.')
  return value
}
function scalar(value) {
  if (
    typeof value === 'boolean' ||
    Number.isFinite(value) ||
    (typeof value === 'string' && value.length <= 1024)
  )
    return value
  throw new Error('Unsupported preferences value.')
}
function whole(value) {
  if (!Number.isSafeInteger(value)) throw new Error('Unsupported integer range.')
  return value
}
function asDouble(value) {
  if (typeof value === 'boolean') return Number(value)
  const n = typeof value === 'string' ? Number.parseFloat(value) : value
  return Number.isFinite(n) ? n : 0
}
function asInteger(value) {
  const n = Math.trunc(asDouble(value))
  return Number.isSafeInteger(n) ? n : 0
}
function asBool(value) {
  return Number(typeof value === 'string' ? /^\s*(?:[yt]|[+-]?0*[1-9])/i.test(value) : !!value)
}
function asText(value) {
  return typeof value === 'boolean' ? String(Number(value)) : String(value)
}

export function createUIKit({
  alloc,
  get,
  string,
  readString,
  application = 0,
  defaults = new Map(),
  images = new Map(),
}) {
  // The owner snapshots this app-specific map between events. Keep guest
  // pointers out of it, and check restored data before exposing it to the app.
  if (!(defaults instanceof Map) || defaults.size > MAX_KEYS) throw new Error('Invalid preferences store.')
  for (const [key, value] of defaults) {
    keyFor(key)
    scalar(value)
  }
  let screen = 0,
    window = 0,
    standard = 0
  const mainScreen = () => (screen ||= alloc('UIScreen'))
  const text = (ptr) => (ptr ? checked(string(ptr)) : '')
  // Retain a single guest object for identical immutable factory values. Apps
  // commonly request the same colors, fonts and captions on every refresh.
  const namedImages = new Map(),
    strings = new Map(),
    numbers = new Map(),
    colors = new Map(),
    fonts = new Map()
  function makeText(value) {
    checked(value)
    if (!strings.has(value)) strings.set(value, alloc('NSString', { value }))
    return strings.get(value)
  }
  // Resolve an existing, owner-supplied PNG descriptor. Never interpret an
  // image name as a file path or let app data choose an arbitrary URL.
  function imageNamed(name) {
    if (!name || name.length > 255 || /[\\/:\0]/.test(name) || !(images instanceof Map)) return 0
    const key = name.replace(/\.png$/i, '')
    const entry = images.get(key) ?? images.get(key.toLowerCase())
    if (
      !entry ||
      !Number.isSafeInteger(entry.index) ||
      entry.index < 0 ||
      !Number.isFinite(entry.width) ||
      !Number.isFinite(entry.height) ||
      entry.width <= 0 ||
      entry.height <= 0 ||
      entry.width > 32768 ||
      entry.height > 32768
    )
      return 0
    if (!namedImages.has(entry.index))
      namedImages.set(
        entry.index,
        alloc('UIImage', { imageIndex: entry.index, size: [entry.width, entry.height] }),
      )
    return namedImages.get(entry.index)
  }
  function imageInfo(ptr) {
    const info = object(ptr)
    if (namedImages.get(info.imageIndex) !== ptr) throw new Error('Invalid image resource.')
    return info
  }
  function makeNumber(value) {
    if (typeof value !== 'boolean' && !Number.isFinite(value)) throw new Error('Invalid NSNumber.')
    if (!numbers.has(value)) numbers.set(value, alloc('NSNumber', { number: value }))
    return numbers.get(value)
  }
  function boxed(value) {
    if (value === undefined) return 0
    return typeof value === 'string' ? makeText(value) : makeNumber(value)
  }
  function unbox(ptr) {
    if (!ptr) return undefined
    const obj = object(ptr)
    if (stringClasses.has(obj.className)) return text(ptr)
    if (obj.className === 'NSNumber' && (typeof obj.number === 'boolean' || Number.isFinite(obj.number)))
      return obj.number
    throw new Error('Preferences support strings, numbers and booleans only.')
  }
  function preferenceKey(ptr) {
    if (!ptr || !stringClasses.has(object(ptr).className)) throw new Error('Invalid preferences key.')
    return keyFor(text(ptr))
  }
  function save(ptr, value) {
    const key = preferenceKey(ptr)
    if (value === undefined) defaults.delete(key)
    else {
      if (!defaults.has(key) && defaults.size >= MAX_KEYS) throw new Error('Too many preferences keys.')
      defaults.set(key, scalar(value))
    }
    return 0
  }
  function preferences(selector, a, b, fp) {
    switch (selector) {
      case 'setObject:forKey:':
        return save(b, unbox(a))
      case 'setInteger:forKey:':
        return save(b, whole(a))
      case 'setBool:forKey:':
        return save(b, !!(a & 1))
      // A floating-point argument consumes d0, leaving the key in x2.
      case 'setDouble:forKey:':
        if (!Number.isFinite(fp[0])) throw new Error('Invalid preferences value.')
        return save(a, fp[0])
      case 'removeObjectForKey:':
        return save(a, undefined)
      case 'objectForKey:':
        return boxed(defaults.get(preferenceKey(a)))
      case 'stringForKey:': {
        const value = defaults.get(preferenceKey(a))
        return value === undefined ? 0 : makeText(asText(value))
      }
      case 'integerForKey:':
        return asInteger(defaults.get(preferenceKey(a)))
      case 'boolForKey:':
        return asBool(defaults.get(preferenceKey(a)))
      case 'doubleForKey:':
        return [asDouble(defaults.get(preferenceKey(a)))]
      case 'synchronize':
        return 1
      default:
        return undefined
    }
  }
  function makeColor(r, g, b, a = 1) {
    const rgba = [r, g, b, clamp(a, 1)]
    const key = rgba.join(',')
    if (!colors.has(key)) colors.set(key, alloc('UIColor', { rgba }))
    return colors.get(key)
  }
  const cssColor = (ptr, fallback) => {
    const rgba = ptr && get(ptr)?.rgba
    if (!rgba) return fallback
    const [r, g, b, a] = rgba
    return a === 1 ? 'rgb(' + [r, g, b].join(', ') + ')' : 'rgba(' + rgba.join(', ') + ')'
  }
  function object(id) {
    const value = get(id)
    if (!value) throw new Error('Invalid UIKit object.')
    return value
  }
  function view(id, kind) {
    const obj = object(id)
    if (!obj.uiKind) {
      const name = kind || obj.className
      if (!viewClasses.has(name)) throw new Error('Expected a UIView.')
      obj.uiKind = name
      obj.frame = name === 'UIWindow' ? [...SCREEN] : [0, 0, 0, 0]
      obj.children = []
      obj.parent = 0
    }
    return obj
  }
  function remove(childId) {
    const child = view(childId)
    if (!child.parent) return
    const parent = view(child.parent)
    parent.children = parent.children.filter((id) => id !== childId)
    child.parent = 0
  }
  function add(id, childId, back = false) {
    const parent = view(id),
      child = view(childId)
    let depth = 0
    for (let cursor = id; cursor; cursor = view(cursor).parent) {
      if (++depth > MAX_DEPTH || cursor === childId) throw new Error('Invalid UIKit view hierarchy.')
    }
    remove(childId)
    if (parent.children.length >= MAX_NODES) throw new Error('Too many UIKit views.')
    if (back) parent.children.unshift(childId)
    else parent.children.push(childId)
    child.parent = id
  }
  function controllerView(controller) {
    if (!controller.view) controller.view = alloc('UIView')
    const root = view(controller.view)
    if (!root.frame[2] && !root.frame[3]) root.frame = [...SCREEN]
    return controller.view
  }
  function mount(id, controllerId) {
    const host = view(id)
    if (host.controller) {
      const old = object(host.controller)
      if (old.view) remove(old.view)
      old.window = 0
    }
    host.controller = controllerId
    if (controllerId) {
      const controller = object(controllerId)
      controller.window = id
      const rootId = controllerView(controller)
      view(rootId).frame = [0, 0, host.frame[2], host.frame[3]]
      add(id, rootId)
    }
  }
  function buttonLabel(button) {
    button.titleLabel ||= alloc('UILabel')
    const label = view(button.titleLabel)
    label.alignment = 1
    return button.titleLabel
  }
  function title(button, colors = false) {
    const states = colors ? button.titleColors : button.titles
    const state = button.disabled ? 2 : button.selected ? 4 : 0
    return states?.get(state) || states?.get(0) || 0
  }
  function setState(states, key, value) {
    if (!value) states.delete(key)
    else {
      if (!states.has(key) && states.size >= 32) throw new Error('Too many button states.')
      states.set(key, value)
    }
    return 0
  }

  // AArch64 passes the components of homogeneous floating-point aggregates
  // in d0...d3, independently of the integer arguments in x2...x7.
  function send(receiver, className, selector, args = [], fp = [], isClass = false) {
    const [a = 0, b = 0, c = 0] = args
    if (isClass) {
      if (className === 'UIImage' && selector === 'imageNamed:') return imageNamed(text(a))
      if (className === 'NSUserDefaults' && selector === 'standardUserDefaults')
        return (standard ||= alloc('NSUserDefaults'))
      if (className === 'NSNumber') {
        switch (selector) {
          case 'numberWithBool:':
            return makeNumber(!!(a & 1))
          case 'numberWithInt:':
            return makeNumber(a | 0)
          case 'numberWithUnsignedInt:':
            return makeNumber(a >>> 0)
          case 'numberWithInteger:':
          case 'numberWithLong:':
          case 'numberWithLongLong:':
            return makeNumber(whole(a))
          case 'numberWithUnsignedInteger:':
          case 'numberWithUnsignedLong:':
          case 'numberWithUnsignedLongLong:':
            if (a < 0) throw new Error('Unsupported integer range.')
            return makeNumber(whole(a))
          case 'numberWithDouble:':
            return makeNumber(fp[0])
        }
      }
      if (className === 'UIScreen' && selector === 'mainScreen') return mainScreen()
      if (className === 'UIApplication' && selector === 'sharedApplication')
        return (application ||= alloc('UIApplication'))
      if (className === 'UIButton' && selector === 'buttonWithType:') {
        const id = alloc('UIButton')
        view(id).buttonType = a
        return id
      }
      if (className === 'UIColor') {
        if (swatches.has(selector)) return makeColor(...swatches.get(selector))
        if (
          selector === 'colorWithRed:green:blue:alpha:' ||
          selector === 'colorWithDisplayP3Red:green:blue:alpha:'
        )
          return makeColor(component(fp[0]), component(fp[1]), component(fp[2]), fp[3])
        if (selector === 'colorWithWhite:alpha:') {
          const white = component(fp[0])
          return makeColor(white, white, white, fp[1])
        }
      }
      if (className === 'UIFont') {
        if (selector === 'systemFontSize') return [17]
        if (selector === 'buttonFontSize') return [18]
        if (
          [
            'systemFontOfSize:',
            'boldSystemFontOfSize:',
            'systemFontOfSize:weight:',
            'monospacedSystemFontOfSize:weight:',
          ].includes(selector)
        ) {
          const bold = selector === 'boldSystemFontOfSize:' || (selector.endsWith('weight:') && fp[1] >= 0.23)
          const fontSize = clamp(fp[0] === 0 ? 17 : fp[0], 512, 1)
          const key = fontSize + (bold ? 'b' : 'r')
          if (!fonts.has(key)) fonts.set(key, alloc('UIFont', { fontSize, bold }))
          return fonts.get(key)
        }
      }
      if (stringClasses.has(className)) {
        if (selector === 'string') return makeText('')
        if (selector === 'stringWithUTF8String:') return a ? makeText(readString(a)) : 0
        if (selector === 'stringWithString:') return makeText(text(a))
      }
      return undefined
    }
    if (!receiver) return 0
    if (selector === 'init') {
      if (viewClasses.has(className)) view(receiver, className)
      return receiver
    }
    if (className === 'NSUserDefaults') return preferences(selector, a, b, fp)
    if (className === 'UIImage' && selector === 'size') return [...imageInfo(receiver).size]
    if (className === 'NSNumber' || stringClasses.has(className)) {
      const value = () => (className === 'NSNumber' ? object(receiver).number : text(receiver))
      switch (selector) {
        case 'boolValue':
          return asBool(value())
        case 'intValue':
          return asInteger(value()) | 0
        case 'unsignedIntValue':
          return asInteger(value()) >>> 0
        case 'integerValue':
        case 'longValue':
        case 'longLongValue':
          return asInteger(value())
        case 'doubleValue':
          return [asDouble(value())]
      }
      if (className === 'NSNumber' && (selector === 'stringValue' || selector === 'description'))
        return makeText(asText(value()))
    }
    if (stringClasses.has(className)) {
      switch (selector) {
        case 'initWithUTF8String:':
        case 'initWithString:':
          if (!a) return 0
          if (strings.get(object(receiver).value) === receiver)
            throw new Error('Cannot reinitialize an immutable string.')
          object(receiver).value = selector === 'initWithString:' ? text(a) : checked(readString(a))
          return receiver
        case 'length':
          return text(receiver).length
        case 'description':
          return receiver
        case 'isEqualToString:':
          return Number(!!a && text(receiver) === text(a))
        case 'stringByAppendingString:':
          return makeText(text(receiver) + text(a))
        case 'uppercaseString':
          return makeText(text(receiver).toUpperCase())
        case 'lowercaseString':
          return makeText(text(receiver).toLowerCase())
        default:
          return undefined
      }
    }
    if (className === 'UIScreen') {
      if (selector === 'bounds') return [...SCREEN]
      if (selector === 'scale') return [3]
    }
    if (className === 'UIApplication') {
      if (selector === 'keyWindow') return window
      if (selector === 'delegate') return object(receiver).delegate || 0
      if (selector === 'setDelegate:') {
        if (a) object(a)
        object(receiver).delegate = a
        return 0
      }
    }
    if (className === 'UIFont' && selector === 'pointSize') return [object(receiver).fontSize || 17]
    if (className === 'UIColor' && selector === 'colorWithAlphaComponent:') {
      const [r, g, b] = object(receiver).rgba
      return makeColor(r, g, b, fp[0])
    }
    if (className === 'CALayer') {
      const layer = object(receiver)
      if (selector === 'cornerRadius') return [layer.radius || 0]
      if (selector === 'setCornerRadius:') {
        layer.radius = clamp(fp[0], 32768)
        return 0
      }
    }
    if (className === 'UIViewController') {
      const controller = object(receiver)
      switch (selector) {
        case 'initWithNibName:bundle:':
          return a ? undefined : receiver
        case 'view':
          return controllerView(controller)
        case 'isViewLoaded':
          return Number(!!controller.view)
        case 'setView:':
          if (controller.view && controller.window) remove(controller.view)
          controller.view = a
          if (a && controller.window) {
            const host = view(controller.window)
            view(a).frame = [0, 0, host.frame[2], host.frame[3]]
            add(controller.window, a)
          }
          return 0
        case 'viewDidLoad':
        case 'viewWillAppear:':
        case 'viewDidAppear:':
          return 0
        case 'title':
          return controller.title || 0
        case 'setTitle:':
          controller.title = a
          return 0
      }
    }
    if (!viewClasses.has(className)) return undefined
    const obj = view(receiver, className)
    if (obj.uiKind === 'UIImageView') {
      if (selector === 'image') return obj.image || 0
      if (selector === 'initWithImage:' || selector === 'setImage:') {
        const size = a ? imageInfo(a).size : [0, 0]
        obj.image = a
        if (selector === 'initWithImage:') {
          obj.frame = [0, 0, ...size]
          return receiver
        }
        return 0
      }
    }
    if (obj.uiKind === 'UIWindow') {
      switch (selector) {
        case 'makeKeyAndVisible':
          window = receiver
          obj.hidden = false
          return 0
        case 'makeKeyWindow':
          window = receiver
          return 0
        case 'isKeyWindow':
          return Number(window === receiver)
        case 'setRootViewController:':
          mount(receiver, a)
          return 0
        case 'rootViewController':
          return obj.controller || 0
        case 'screen':
          return mainScreen()
      }
    }
    if (obj.uiKind === 'UIButton') {
      switch (selector) {
        case 'titleLabel':
          return buttonLabel(obj)
        case 'setTitle:forState:':
          return setState((obj.titles ||= new Map()), b, a)
        case 'setTitleColor:forState:':
          return setState((obj.titleColors ||= new Map()), b, a)
        case 'currentTitle':
          return title(obj)
        case 'currentTitleColor':
          return title(obj, true)
        case 'titleForState:':
          return obj.titles?.get(a) || obj.titles?.get(0) || 0
        case 'titleColorForState:':
          return obj.titleColors?.get(a) || obj.titleColors?.get(0) || 0
        case 'addTarget:action:forControlEvents:':
          if (c & TAP_EVENTS) obj.action = { target: a, selector: b, sender: receiver }
          return 0
        case 'removeTarget:action:forControlEvents:':
          if (c & TAP_EVENTS && (!a || a === obj.action?.target) && (!b || b === obj.action?.selector))
            delete obj.action
          return 0
        case 'setEnabled:':
          obj.disabled = !(a & 1)
          return 0
        case 'isEnabled':
          return Number(!obj.disabled)
        case 'setSelected:':
          obj.selected = !!(a & 1)
          return 0
        case 'isSelected':
          return Number(!!obj.selected)
      }
    }
    switch (selector) {
      case 'initWithFrame:':
        obj.frame = rect(fp)
        return receiver
      case 'setFrame:':
        obj.frame = rect(fp)
        return 0
      case 'setContentMode:':
        if (!Number.isInteger(a) || a < 0 || a > 12) throw new Error('Invalid image content mode.')
        obj.contentMode = a
        return 0
      case 'contentMode':
        return obj.contentMode || 0
      case 'frame':
        return [...obj.frame]
      case 'bounds':
        return [0, 0, obj.frame[2], obj.frame[3]]
      case 'center':
        return [obj.frame[0] + obj.frame[2] / 2, obj.frame[1] + obj.frame[3] / 2]
      case 'setCenter:':
        obj.frame[0] = point(fp[0]) - obj.frame[2] / 2
        obj.frame[1] = point(fp[1]) - obj.frame[3] / 2
        return 0
      case 'layer':
        return (obj.layer ||= alloc('CALayer'))
      case 'setHidden:':
        obj.hidden = !!(a & 1)
        if (!obj.hidden && obj.uiKind === 'UIWindow' && !window) window = receiver
        return 0
      case 'isHidden':
        return Number(!!obj.hidden)
      case 'setUserInteractionEnabled:':
        obj.ignoreTouches = !(a & 1)
        return 0
      case 'isUserInteractionEnabled':
        return Number(!obj.ignoreTouches)
      case 'setTag:':
        obj.tag = a
        return 0
      case 'tag':
        return obj.tag || 0
      case 'addSubview:':
        add(receiver, a)
        return 0
      case 'removeFromSuperview':
        remove(receiver)
        return 0
      case 'bringSubviewToFront:':
      case 'sendSubviewToBack:':
        if (obj.children.includes(a)) add(receiver, a, selector === 'sendSubviewToBack:')
        return 0
      case 'superview':
        return obj.parent
      case 'setBackgroundColor:':
        obj.background = a
        return 0
      case 'backgroundColor':
        return obj.background || 0
      case 'setTintColor:':
        obj.tint = a
        return 0
      case 'tintColor':
        return obj.tint || 0
      case 'setText:':
        obj.text = a
        return 0
      case 'text':
        return obj.text || 0
      case 'setTextColor:':
        obj.color = a
        return 0
      case 'textColor':
        return obj.color || 0
      case 'setFont:':
        obj.font = a
        return 0
      case 'font':
        return obj.font || 0
      case 'setTextAlignment:':
        obj.alignment = a
        return 0
      case 'textAlignment':
        return obj.alignment || 0
      default:
        return undefined
    }
  }

  function scene() {
    const nodes = []
    function visit(id, x, y, depth, interactive) {
      if (depth > MAX_DEPTH || nodes.length >= MAX_NODES) throw new Error('Too many UIKit views.')
      const obj = view(id)
      if (obj.hidden) return
      const [left, top, width, height] = obj.frame
      const button = obj.uiKind === 'UIButton'
      const type = button ? 'button' : obj.uiKind === 'UILabel' ? 'label' : 'view'
      const node = {
        id,
        type,
        x: x + left,
        y: y + top,
        width,
        height,
        background: cssColor(obj.background, 'rgba(0, 0, 0, 0)'),
      }
      if (obj.layer) node.radius = object(obj.layer).radius || 0
      if (obj.uiKind === 'UIImageView' && obj.image) {
        node.imageIndex = imageInfo(obj.image).imageIndex
        node.imageMode = obj.contentMode || 0
      }
      const enabled = interactive && !obj.ignoreTouches
      if (type !== 'view') {
        const label = button && obj.titleLabel ? object(obj.titleLabel) : obj
        const font = (label.font || obj.font) && get(label.font || obj.font)
        node.fontSize = font?.fontSize || (button ? 18 : 17)
        node.bold = !!font?.bold
        node.text = text(button ? title(obj) || label.text : obj.text)
        node.align = button || label.alignment === 1 ? 'center' : label.alignment === 2 ? 'right' : 'left'
        const color = button ? title(obj, true) || label.color || obj.tint : obj.color
        node.color = cssColor(
          color,
          button ? (obj.buttonType === 1 ? 'rgb(0, 122, 255)' : 'rgb(255, 255, 255)') : 'rgb(0, 0, 0)',
        )
        if (button) node.enabled = enabled && !obj.disabled
      }
      nodes.push(node)
      for (const child of obj.children) visit(child, node.x, node.y, depth + 1, enabled)
    }
    if (window) visit(window, 0, 0, 0, true)
    return { width: WIDTH, height: HEIGHT, nodes }
  }
  function tap(id) {
    if (!Number.isSafeInteger(id) || id <= 0 || !window) return null
    const control = get(id)
    if (!control?.action?.selector || control.disabled || control.uiKind !== 'UIButton') return null
    let depth = 0
    for (let cursor = id; cursor && ++depth <= MAX_DEPTH + 1; cursor = view(cursor).parent) {
      const obj = view(cursor)
      if (obj.hidden || obj.ignoreTouches) return null
      if (cursor === window) return { ...control.action }
    }
    return null
  }
  return { send, scene, tap }
}
