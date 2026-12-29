'use strict'

// A deliberately small application ABI. The worker implements these symbols
// itself. It never resolves an import against a Windows library.
const classes = new Set([
  'NSObject',
  'NSString',
  'NSNumber',
  'NSUserDefaults',
  'NSConstantString',
  'NSAutoreleasePool',
  'UIResponder',
  'UIApplication',
  'UIWindow',
  'UIViewController',
  'UIView',
  'UILabel',
  'UIButton',
  'UIFont',
  'UIColor',
  'UIScreen',
  'UIControl',
  'UIImageView',
  'UIImage',
])
const imports = new Set([
  '_UIApplicationMain',
  '_NSStringFromClass',
  '_NSClassFromString',
  '_NSSelectorFromString',
  '_NSStringFromSelector',
  '_objc_msgSend',
  '_objc_msgSendSuper2',
  '_objc_msgSendSuper',
  '_objc_getClass',
  '_objc_lookUpClass',
  '_object_getClass',
  '_objc_alloc',
  '_objc_alloc_init',
  '_objc_opt_new',
  '_objc_opt_class',
  '_objc_opt_self',
  '_objc_opt_isKindOfClass',
  '_objc_opt_respondsToSelector',
  '_objc_retain',
  '_objc_retainAutoreleasedReturnValue',
  '_objc_retainAutorelease',
  '_objc_retainAutoreleaseReturnValue',
  '_objc_retainBlock',
  '_objc_autorelease',
  '_objc_autoreleaseReturnValue',
  '_objc_claimAutoreleasedReturnValue',
  '_objc_unsafeClaimAutoreleasedReturnValue',
  '_objc_release',
  '_objc_storeStrong',
  '_objc_autoreleasePoolPush',
  '_objc_autoreleasePoolPop',
  '_sel_registerName',
  '_sel_getName',
  '_malloc',
  '_calloc',
  '_free',
  '_memcpy',
  '_memmove',
  '_memset',
  '_strlen',
  '_strcmp',
  '_snprintf',
  '___stack_chk_fail',
  '___stack_chk_guard',
  '__NSConcreteGlobalBlock',
  '___CFConstantStringClassReference',
  '__objc_empty_cache',
  'dyld_stub_binder',
  '_CGRectZero',
  '_CGPointZero',
  '_CGSizeZero',
  '_UIEdgeInsetsZero',
])
function checkSupport(image) {
  const names = image.libraries.map((s) => s.split('/').pop())
  const frameworks = [...new Set(names.filter((s) => !s.endsWith('.dylib')))].slice(0, 12)
  const unsupported = (reason) => ({ status: 'unsupported', reason, frameworks })
  if (names.some((s) => s === 'SwiftUI' || s === 'SwiftUICore'))
    return unsupported('SwiftUI is unavailable in the Windows runtime.')
  if (names.some((s) => s.startsWith('libswift')))
    return unsupported('This app requires the iOS Swift runtime.')
  if (!image.bindings.some((b) => b.name === '_UIApplicationMain'))
    return unsupported('No supported UIKit app entry point was found.')
  if (image.sections.some((s) => s.name === '__mod_init_func' && s.size))
    return unsupported('This app uses startup routines that aren’t supported.')
  for (const { name } of image.bindings) {
    if (imports.has(name) || name.startsWith('_objc_msgSend$')) continue
    const cls = /^_OBJC_(?:META)?CLASS_\$_([A-Za-z0-9_]+)$/.exec(name)?.[1]
    if (cls && classes.has(cls)) continue
    const dependency = (cls || name.replace(/^_+/, '')).replace(/[^A-Za-z0-9_:.$]/g, '').slice(0, 55)
    return unsupported(
      'This app needs an unsupported iOS API' + (dependency ? ' (' + dependency + ')' : '') + '.',
    )
  }
  return { status: 'candidate', frameworks }
}
module.exports = checkSupport
