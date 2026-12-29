// Original, programmatic iPhone app. This file can also be compiled as a
// non-ARC Objective-C source against the normal iPhoneOS SDK.
#if __has_include(<UIKit/UIKit.h>)
#import <UIKit/UIKit.h>
#else
// Only the API declarations needed by this source. On ARM64 a CGRect is
// passed as a homogeneous aggregate of four double-precision values.
typedef struct { double x, y; } CGPoint;
typedef struct { double width, height; } CGSize;
typedef struct { CGPoint origin; CGSize size; } CGRect;
typedef _Bool BOOL;
@interface NSObject
+ (id)alloc;
- (id)init;
- (void)release;
@end
@interface NSString : NSObject
+ (id)stringWithUTF8String:(const char *)s;
@end
@interface UIResponder : NSObject @end
@interface UIScreen : NSObject
+ (UIScreen *)mainScreen;
- (CGRect)bounds;
@end
@interface UIColor : NSObject
+ (UIColor *)colorWithRed:(double)r green:(double)g blue:(double)b alpha:(double)a;
@end
@interface UIFont : NSObject
+ (UIFont *)boldSystemFontOfSize:(double)points;
+ (UIFont *)systemFontOfSize:(double)points;
@end
@interface CALayer : NSObject
- (void)setCornerRadius:(double)radius;
@end
@interface UIView : UIResponder
- (id)initWithFrame:(CGRect)frame;
- (void)setFrame:(CGRect)frame;
- (void)setBackgroundColor:(UIColor *)color;
- (void)addSubview:(UIView *)item;
- (CALayer *)layer;
@end
@interface UIViewController : UIResponder
- (void)setView:(UIView *)view;
@end
@interface UIWindow : UIView
- (void)setRootViewController:(UIViewController *)controller;
- (void)makeKeyAndVisible;
@end
@interface UILabel : UIView
- (void)setFont:(UIFont *)font;
- (void)setText:(NSString *)text;
- (void)setTextColor:(UIColor *)color;
- (void)setTextAlignment:(long)alignment;
@end
@interface UIButton : UIView
+ (UIButton *)buttonWithType:(long)kind;
- (UILabel *)titleLabel;
- (void)setTitle:(NSString *)caption forState:(unsigned long)state;
- (void)setTitleColor:(UIColor *)color forState:(unsigned long)state;
- (void)addTarget:(id)target action:(SEL)action forControlEvents:(unsigned long)events;
@end
@interface UIApplication : UIResponder @end
@interface NSDictionary : NSObject @end
@protocol UIApplicationDelegate @end
extern int UIApplicationMain(int argc, char **argv, NSString *principal, NSString *delegate);
#endif

static UIWindow *appWindow;
static UIView *board;
static UILabel *scores[2], *headline;
static UIView *pips[2][7];
static int points[2];
static double width, height;
static const char *digits[] = {"0", "1", "2", "3", "4", "5", "6", "7"};

static NSString *text(const char *s) { return [NSString stringWithUTF8String:s]; }
static UIColor *rgb(double r, double g, double b) {
    return [UIColor colorWithRed:r green:g blue:b alpha:1.0];
}
static UIColor *ink(void) { return rgb(0.06, 0.09, 0.16); }
static UIColor *accent(int team) {
    return team == 0 ? rgb(1.0, 0.71, 0.47) : rgb(0.36, 0.90, 0.79);
}
static CGRect box(double x, double y, double w, double h) {
    return (CGRect){{x * width, y * height}, {w * width, h * height}};
}
static UILabel *label(const char *value, CGRect frame, double size, UIColor *color, BOOL bold) {
    UILabel *item = [[UILabel alloc] initWithFrame:frame];
    [item setText:text(value)];
    [item setTextColor:color];
    [item setFont:bold ? [UIFont boldSystemFontOfSize:size] : [UIFont systemFontOfSize:size]];
    [item setTextAlignment:1];
    [board addSubview:item];
    [item release];
    return item;
}
static UIView *panel(CGRect frame, UIColor *color, double radius) {
    UIView *item = [[UIView alloc] initWithFrame:frame];
    [item setBackgroundColor:color];
    [[item layer] setCornerRadius:radius];
    [board addSubview:item];
    [item release];
    return item;
}
static void button(const char *value, CGRect frame, UIColor *bg, UIColor *fg, id owner, SEL action) {
    UIButton *item = [UIButton buttonWithType:0];
    [item setFrame:frame];
    [item setBackgroundColor:bg];
    [[item layer] setCornerRadius:16.0];
    [[item titleLabel] setFont:[UIFont boldSystemFontOfSize:18.0]];
    [item setTitle:text(value) forState:0];
    [item setTitleColor:fg forState:0];
    [item addTarget:owner action:action forControlEvents:1UL << 6];
    [board addSubview:item];
}
static void refresh(void) {
    const char *message = "First to seven";
    if (points[0] == 7) message = "Home wins!";
    else if (points[1] == 7) message = "Away wins!";
    else if (points[0] == 6 || points[1] == 6) message = "Match point";
    [headline setText:text(message)];
    for (int t = 0; t < 2; t++) {
        [scores[t] setText:text(digits[points[t]])];
        for (int p = 0; p < 7; p++) {
            [pips[t][p] setBackgroundColor:p < points[t] ? accent(t) : rgb(0.24, 0.29, 0.38)];
        }
    }
}
static void score(int t) {
    if (points[0] < 7 && points[1] < 7) {
        points[t]++;
        refresh();
    }
}

@interface RallyDelegate : UIResponder <UIApplicationDelegate>
@end
@implementation RallyDelegate
- (UIWindow *)window { return appWindow; }
- (void)home:(id)sender { score(0); }
- (void)away:(id)sender { score(1); }
- (void)reset:(id)sender { points[0] = points[1] = 0; refresh(); }
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
    CGRect frame = [[UIScreen mainScreen] bounds];
    width = frame.size.width;
    height = frame.size.height;
    appWindow = [[UIWindow alloc] initWithFrame:frame];
    UIViewController *controller = [[UIViewController alloc] init];
    board = [[UIView alloc] initWithFrame:frame];
    [board setBackgroundColor:ink()];
    [controller setView:board];
    [board release];
    [appWindow setRootViewController:controller];
    [controller release];
    UIColor *paper = rgb(0.99, 0.99, 0.97);
    UIColor *slate = rgb(0.105, 0.145, 0.23);
    UIColor *muted = rgb(0.68, 0.74, 0.84);
    label("Rally", box(0, 0.090, 1, 0.080), 38, paper, 1);
    headline = label("First to seven", box(0, 0.164, 1, 0.050), 18, muted, 0);
    for (int t = 0; t < 2; t++) {
        double x = t ? 0.515 : 0.055;
        panel(box(x, 0.270, 0.430, 0.32), slate, 24);
        label(t ? "AWAY" : "HOME", box(x, 0.305, 0.430, 0.036), 15, accent(t), 1);
        scores[t] = label("0", box(x, 0.342, 0.430, 0.177), width * 0.235, paper, 1);
        for (int p = 0; p < 7; p++) {
            pips[t][p] = panel(box(x + 0.052 + 0.048 * p, 0.535, 0.038, 0.009), slate, 3);
        }
        button(t ? "+1 Away" : "+1 Home", box(x, 0.612, 0.430, 0.095), accent(t), ink(), self,
               t ? @selector(away:) : @selector(home:));
    }
    button("New match", box(0.230, 0.804, 0.540, 0.084), slate, paper, self, @selector(reset:));
    [appWindow makeKeyAndVisible];
    return 1;
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, (id)0, text("RallyDelegate"));
    }
}
