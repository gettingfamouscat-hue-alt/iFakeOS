// A tiny iPhone OS 3.0 application. The few declarations below describe the
// classic 32-bit Objective-C ABI, so this source needs no Apple SDK headers.
typedef struct { float x, y, width, height; } Rect;

@interface NSObject {
    Class isa;
}
+ (id)alloc;
- (id)init;
- (void)release;
@end

@interface NSString : NSObject
+ (id)stringWithUTF8String:(const char *)text;
@end
@interface NSAutoreleasePool : NSObject
@end
@interface UIColor : NSObject
+ (id)colorWithRed:(float)red green:(float)green blue:(float)blue alpha:(float)alpha;
+ (id)clearColor;
@end
@interface UIFont : NSObject
+ (id)boldSystemFontOfSize:(float)points;
@end
@interface UIView : NSObject
- (id)initWithFrame:(Rect)frame;
- (void)setFrame:(Rect)frame;
- (void)setBackgroundColor:(UIColor *)color;
- (void)addSubview:(UIView *)child;
@end
@interface UIWindow : UIView
- (void)makeKeyAndVisible;
@end
@interface UILabel : UIView
- (void)setFont:(UIFont *)font;
- (void)setText:(NSString *)text;
- (void)setTextColor:(UIColor *)color;
- (void)setTextAlignment:(int)alignment;
@end
@interface UIButton : UIView
+ (id)buttonWithType:(int)style;
- (void)setFont:(UIFont *)font;
- (void)setTitle:(NSString *)title forState:(unsigned)state;
- (void)setTitleColor:(UIColor *)color forState:(unsigned)state;
- (void)addTarget:(id)target action:(SEL)action forControlEvents:(unsigned)events;
@end

extern int UIApplicationMain(int argc, char **argv, NSString *principal, NSString *delegate);
extern int snprintf(char *s, unsigned long n, const char *format, ...);
extern int puts(const char *line);
extern int strcmp(const char *a, const char *b);
extern void exit(int code) __attribute__((noreturn));

static NSString *text(const char *s) { return [NSString stringWithUTF8String:s]; }
static UIColor *rgb(float red, float green, float blue) {
    return [UIColor colorWithRed:red green:green blue:blue alpha:1.0f];
}

static UIWindow *window;
static UILabel *number;
static UIView *marks[10];
static int count, checking;

static UILabel *label(const char *s, float y, float height, float size, UIColor *ink) {
    UILabel *item = [[UILabel alloc] initWithFrame:(Rect){0, y, 320, height}];
    [item setBackgroundColor:[UIColor clearColor]];
    [item setFont:[UIFont boldSystemFontOfSize:size]];
    [item setTextColor:ink];
    [item setTextAlignment:1]; // centered
    [item setText:text(s)];
    [window addSubview:item];
    [item release];
    return item;
}

static void button(const char *caption, Rect rect, UIColor *background, UIColor *ink,
                   id owner, SEL selector) {
    UIButton *b = [UIButton buttonWithType:0];
    [b setFrame:rect];
    [b setBackgroundColor:background];
    [b setFont:[UIFont boldSystemFontOfSize:20]];
    [b setTitle:text(caption) forState:0];
    [b setTitleColor:ink forState:0];
    [b addTarget:owner action:selector forControlEvents:1 << 6]; // touch up inside
    [window addSubview:b];
}

static void showCount(void) {
    char value[8];
    snprintf(value, sizeof(value), "%d", count);
    [number setText:text(value)];
    UIColor *mint = rgb(0.49f, 0.96f, 0.81f);
    UIColor *slate = rgb(0.17f, 0.23f, 0.32f);
    int progress = count ? (count - 1) % 10 + 1 : 0;
    for (int i = 0; i < 10; i++) {
        [marks[i] setBackgroundColor:i < progress ? mint : slate];
    }
}

@interface CounterDelegate : NSObject
- (void)applicationDidFinishLaunching:(id)application;
- (void)add:(id)sender;
- (void)undo:(id)sender;
- (void)reset:(id)sender;
@end

@implementation CounterDelegate
- (void)add:(id)sender {
    if (count < 9999) count++;
    showCount();
}
- (void)undo:(id)sender {
    if (count > 0) count--;
    showCount();
}
- (void)reset:(id)sender {
    count = 0;
    showCount();
}
- (void)applicationDidFinishLaunching:(id)application {
    UIColor *navy = rgb(0.055f, 0.085f, 0.15f);
    UIColor *mint = rgb(0.49f, 0.96f, 0.81f);
    UIColor *white = rgb(0.97f, 0.99f, 1.0f);
    UIColor *slate = rgb(0.14f, 0.19f, 0.28f);
    window = [[UIWindow alloc] initWithFrame:(Rect){0, 0, 320, 480}];
    [window setBackgroundColor:navy];
    label("COUNTER", 43, 30, 17, mint);
    number = label("0", 84, 132, 105, white);
    for (int i = 0; i < 10; i++) {
        UIView *mark = [[UIView alloc] initWithFrame:(Rect){32 + 26 * i, 240, 22, 6}];
        marks[i] = mark;
        [window addSubview:mark];
        [mark release];
    }
    showCount();
    button("Add one", (Rect){30, 290, 260, 68}, mint, navy, self, @selector(add:));
    button("Undo", (Rect){30, 370, 124, 58}, slate, white, self, @selector(undo:));
    button("Reset", (Rect){166, 370, 124, 58}, slate, white, self, @selector(reset:));
    [window makeKeyAndVisible];
    if (checking) {
        [self add:self];
        [self add:self];
        [self undo:self];
        if (count != 1) exit(2);
        [self reset:self];
        if (count != 0) exit(3);
        puts("Counter: native UIKit self-check passed");
        exit(0);
    }
}
@end

int main(int argc, char **argv) {
    checking = argc > 1 && strcmp(argv[1], "--check") == 0;
    NSAutoreleasePool *pool = [[NSAutoreleasePool alloc] init];
    int result = UIApplicationMain(argc, argv, (id)0, text("CounterDelegate"));
    [pool release];
    return result;
}
