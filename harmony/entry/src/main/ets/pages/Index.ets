import { webview } from '@kit.ArkWeb';
import { window } from '@kit.ArkUI';
import { ImmersiveTabBar } from '../components/ImmersiveTabBar';

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private static readonly CLOUD_URL =
    'https://limit-up-ladder-32532.app.workbuddy.host/?sharecode=M77FH5XTIH&native=1&v=' + Date.now() + '#view=home';
  private static readonly LOCAL_URL = 'resource://rawfile/index.html#view=home';

  @State private reportUrl: string = Index.CLOUD_URL;
  @State private usingOffline: boolean = false;
  private fallbackDone: boolean = false;
  private retryTimer: number = -1;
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
    // 超时兜底：8 秒内主文档未加载完成，降级到本地离线数据
    this.retryTimer = setTimeout(() => {
      if (!this.fallbackDone) {
        this.fallbackToOffline('timeout');
      }
    }, 8000);
  }

  aboutToDisappear(): void {
    if (this.navTimer >= 0) {
      clearInterval(this.navTimer);
      this.navTimer = -1;
    }
    if (this.retryTimer >= 0) {
      clearTimeout(this.retryTimer);
      this.retryTimer = -1;
    }
  }

  /** 云端加载失败时降级到内置 rawfile，保证始终有数据 */
  private fallbackToOffline(reason: string): void {
    if (this.fallbackDone) {
      return;
    }
    this.fallbackDone = true;
    console.warn(`[LimitUpLadder] fallback to offline: ${reason}`);
    if (this.retryTimer >= 0) {
      clearTimeout(this.retryTimer);
      this.retryTimer = -1;
    }
    this.usingOffline = true;
    this.reportUrl = Index.LOCAL_URL;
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
        if (this.usingOffline) {
          Text('离线模式 · 显示最近一次归档数据')
            .fontSize(12)
            .fontColor('#8e1b1b')
            .backgroundColor('#fdecec')
            .width('100%')
            .textAlign(TextAlign.Center)
            .padding({ top: 4, bottom: 4 })
        }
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
            // 页面加载成功，取消超时兜底
            if (this.retryTimer >= 0) {
              clearTimeout(this.retryTimer);
              this.retryTimer = -1;
            }
            this.controller.runJavaScript("window.scrollTo(0,0);");
          })
          .onHttpErrorReceive((event) => {
            // 主文档 5xx（如 502）时降级到离线
            const code = event.response.getResponseCode();
            if (event.request.isMainFrame() && code >= 500) {
              this.fallbackToOffline('http ' + code);
            }
          })
          .onErrorReceive((event) => {
            // 网络层错误（DNS/超时/连接失败）时降级到离线
            if (event.request.isMainFrame()) {
              this.fallbackToOffline('network error');
            }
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
