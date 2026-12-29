#if __has_include(<UIKit/UIKit.h>)
#import <UIKit/UIKit.h>
#include <stdio.h>
#else
typedef _Bool BOOL;
typedef long NSInteger;
typedef struct { double x, y; } CGPoint;
typedef struct { double width, height; } CGSize;
typedef struct { CGPoint origin; CGSize size; } CGRect;
@interface NSObject { Class isa; }
+ (instancetype)alloc;
+ (Class)class;
- (instancetype)init;
@end
@interface NSString : NSObject
+ (instancetype)stringWithUTF8String:(const char *)s;
@end
@interface NSUserDefaults : NSObject
+ (NSUserDefaults *)standardUserDefaults;
- (NSInteger)integerForKey:(NSString *)key;
- (void)setInteger:(NSInteger)n forKey:(NSString *)key;
@end
@interface UIResponder : NSObject @end
@interface UIScreen : NSObject
+ (UIScreen *)mainScreen;
- (CGRect)bounds;
@end
@interface UIColor : NSObject
+ (UIColor *)blackColor;
+ (UIColor *)whiteColor;
+ (UIColor *)systemBlueColor;
@end
@interface UIFont : NSObject
+ (UIFont *)boldSystemFontOfSize:(double)points;
@end
@interface UIView : UIResponder
- (instancetype)initWithFrame:(CGRect)frame;
- (void)setFrame:(CGRect)frame;
- (void)setBackgroundColor:(UIColor *)color;
- (void)addSubview:(UIView *)child;
@end
@interface UIImage : NSObject
+ (UIImage *)imageNamed:(NSString *)name;
@end
@interface UIImageView : UIView
- (instancetype)initWithImage:(UIImage *)image;
@end
@interface UIViewController : UIResponder
- (UIView *)view;
@end
@interface UIWindow : UIView
- (void)setRootViewController:(UIViewController *)controller;
- (void)makeKeyAndVisible;
@end
@interface UILabel : UIView
- (void)setTextColor:(UIColor *)color;
- (void)setTextAlignment:(long)value;
- (void)setText:(NSString *)text;
- (void)setFont:(UIFont *)font;
@end
@interface UIButton : UIView
+ (UIButton *)buttonWithType:(long)type;
- (void)setTitle:(NSString *)title forState:(unsigned long)state;
- (void)setTitleColor:(UIColor *)title forState:(unsigned long)state;
- (void)addTarget:(id)owner action:(SEL)action forControlEvents:(unsigned long)events;
@end
@interface UIApplication : UIResponder @end
@interface NSDictionary : NSObject @end
@protocol UIApplicationDelegate @end
extern NSString *NSStringFromClass(Class cls);
extern int UIApplicationMain(int argc, char **argv, NSString *principal, NSString *delegate);
extern int snprintf(char *dst, unsigned long size, const char *format, ...);
#endif

@interface PebbleDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic, strong) UIWindow *window;
@property(nonatomic, strong) UILabel *number;
@end

@implementation PebbleDelegate
- (void)refresh {
    NSInteger count = [[NSUserDefaults standardUserDefaults] integerForKey:@"stones"];
    char line[32];
    snprintf(line, sizeof(line), "Pebbles: %d", (int)count);
    [self.number setText:[NSString stringWithUTF8String:line]];
}
- (void)collect:(id)sender {
    NSUserDefaults *defaults = [NSUserDefaults standardUserDefaults];
    NSInteger count = [defaults integerForKey:@"stones"];
    if (count < 99999) [defaults setInteger:count+1 forKey:@"stones"];
    [self refresh];
}
- (BOOL)application:(UIApplication *)app didFinishLaunchingWithOptions:(NSDictionary *)options {
    CGRect frame = [[UIScreen mainScreen] bounds];
    self.window = [[UIWindow alloc] initWithFrame:frame];
    UIViewController *controller = [[UIViewController alloc] init];
    [self.window setRootViewController:controller];
    UIView *surface = [controller view];
    [surface setBackgroundColor:[UIColor whiteColor]];
    double width = frame.size.width, mid = frame.size.height * 0.5;
    UIImageView *stone = [[UIImageView alloc] initWithImage:[UIImage imageNamed:@"Stone"]];
    [stone setFrame:(CGRect){{(width-112)*0.5,mid-220}, {112,112}}];
    [surface addSubview:stone];
    self.number = [[UILabel alloc] initWithFrame:(CGRect){{0, mid-94}, {width, 76}}];
    [self.number setTextColor:[UIColor blackColor]];
    [self.number setFont:[UIFont boldSystemFontOfSize:38.0]];
    [self.number setTextAlignment:1];
    [surface addSubview:self.number];
    UIButton *item = [UIButton buttonWithType:0];
    [item setFrame:(CGRect){{(width-220)*0.5,mid+14}, {220,64}}];
    [item setTitle:@"Collect" forState:0];
    [item setTitleColor:[UIColor whiteColor] forState:0];
    [item setBackgroundColor:[UIColor systemBlueColor]];
    [item addTarget:self action:@selector(collect:) forControlEvents:64];
    [surface addSubview:item];
    [self refresh];
    [self.window makeKeyAndVisible];
    return 1;
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, (id)0, NSStringFromClass([PebbleDelegate class]));
    }
}
