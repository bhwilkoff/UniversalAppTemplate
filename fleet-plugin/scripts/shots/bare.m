// A capture build on a phone or tablet is opened once with this loaded and nothing else of the app changed: one window of one
// flat color over all of the app. Whatever else is then on the screen is not the app's (shots/floating.py).
#import <UIKit/UIKit.h>

@interface ShotsBare : UIViewController
@end

@implementation ShotsBare
- (void)viewDidLoad { [super viewDidLoad]; self.view.backgroundColor = [UIColor colorWithRed:1 green:0 blue:1 alpha:1]; }
- (BOOL)prefersStatusBarHidden { return NO; }
- (BOOL)prefersHomeIndicatorAutoHidden { return YES; }
@end

static UIWindow *bare;

static void cover(void) {
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
        if (![scene isKindOfClass:UIWindowScene.class]) continue;
        if (!bare) {
            bare = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
            bare.windowLevel = UIWindowLevelAlert + 1000;
            bare.rootViewController = [ShotsBare new];
        }
        bare.hidden = NO;
        [UIApplication.sharedApplication sendAction:@selector(resignFirstResponder) to:nil from:nil forEvent:nil];
        return;
    }
}

__attribute__((constructor)) static void start(void) {
    if (!getenv("APP_SHOTS_BARE")) return;
    [NSNotificationCenter.defaultCenter addObserverForName:UIApplicationDidBecomeActiveNotification object:nil
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
        cover();
        // A sheet or a splash the app puts up a moment later is under this window's level, and this asks again anyway.
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_main_queue(), ^{ cover(); });
    }];
}
