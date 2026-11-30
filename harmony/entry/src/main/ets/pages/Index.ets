import { webview } from '@kit.ArkWeb';
import { window } from '@kit.ArkUI';
import { ImmersiveTabBar } from '../components/ImmersiveTabBar';

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private reportUrl: string =
    'https://limit-up-ladder-32532.app.workbuddy.host/?sharecode=M77FH5XTIH&native=1&v=' + Date.now() + '#view=home';

  @State private selectedTab: number = 0;
  @State private statusBarHeight: number = 0;
  @State private dockInset: number = 96;
  private navTimer: number = -1;

  aboutToAppear(): void {
    try {
      window.getLastWindow(this.getUIContext().getHostContext()).then((win: window.Window) => {
        const area = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
        this.statusBarHeight = this.getUIContext().px2vp(area.topRect.height);
        const navArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
        this.dockInset = 78 + this.getUIContext().px2vp(navArea.bottomRect.height);
      }).catch(() => {});
    } catch (error) {
      console.warn(`[LimitUpLadder] status bar init failed: ${JSON.stringify(error)}`);
    }
    this.navTimer = setInterval(() => {
      this.syncTabFromWeb();
    }, 400);
  }

  aboutToDisappear(): void {
    if (this.navTimer >= 0) {
      clearInterval(this.navTimer);
      this.navTimer = -1;
    }
  }

  private syncTabFromWeb(): void {
    try {
      this.controller.runJavaScript(
        "(window.location.hash.match(/view=([^&]+)/)||[])[1] || ''"
      ).then((rawView: string) => {
        const view: string = rawView.replace(/^["']|["']$/g, '').trim();
        const views: string[] = ['home', 'ladder', 'table', 'theme', 'archive'];
        const idx: number = views.indexOf(view);
        if (idx >= 0 && idx !== this.selectedTab) {
          this.selectedTab = idx;
        }
      }).catch(() => {});
    } catch (error) {}
  }

  private applyTabSwitch(index: number): void {
    try {
      const views: string[] = ['home', 'ladder', 'table', 'theme', 'archive'];
      const view = views[index] || 'ladder';
      this.controller.runJavaScript(
        "location.hash='#view=" + view + "';"
      );
    } catch (error) {
      console.error(`[LimitUpLadder] switchTab failed: ${JSON.stringify(error)}`);
    }
  }

  private switchTab(index: number): void {
    try {
      this.controller.runJavaScript(
        "!!(window.isLimitUpModalOpen && window.isLimitUpModalOpen())"
      ).then((result: string) => {
        if (result === 'true') {
          return;
        }
        this.applyTabSwitch(index);
      }).catch(() => {
        this.applyTabSwitch(index);
      });
    } catch (error) {
      console.error(`[LimitUpLadder] tab guard failed: ${JSON.stringify(error)}`);
      this.applyTabSwitch(index);
    }
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        Web({
          src: this.reportUrl,
          controller: this.controller
        })
          .width('100%')
          .layoutWeight(1)
          .javaScriptAccess(true)
          .domStorageAccess(true)
          .fileAccess(true)
          .onlineImageAccess(true)
          .imageAccess(true)
          .onPageEnd(() => {
            this.controller.runJavaScript("window.scrollTo(0,0);");
          })
      }
      .width('100%')
      .height('100%')
      .padding({ top: 0, bottom: 58 })

      ImmersiveTabBar({
        selectedIndex: $selectedTab,
        onTabChange: (index: number) => {
          this.switchTab(index);
        }
      })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F7F3EC')
  }
}
