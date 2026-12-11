import { webview } from '@kit.ArkWeb';
import { window } from '@kit.ArkUI';
import { ImmersiveTabBar } from '../components/ImmersiveTabBar';

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  // 是否启用全 WebGL 液态玻璃版本（glass/）。保持 false：业务内容用标准版 DOM（梯队排版/K线/进攻退潮全保留）。
  private static readonly USE_GLASS: boolean = false;
  // 是否使用 H5 叠加的液态玻璃 dock。true=隐藏 App 原生底栏、WebView 占满，由标准版页内
  // overlay-boot.js 在底部叠加透明 WebGL 玻璃 dock（业务 DOM 一行不改、页面高清）。
  private static readonly USE_H5_DOCK: boolean = true;
  private static readonly CLOUD_URL = Index.USE_GLASS
    ? 'https://limit-up-ladder-32532.app.workbuddy.host/glass/index.html?sharecode=M77FH5XTIH&native=1&v=' + Date.now()
    : 'https://limit-up-ladder-32532.app.workbuddy.host/?sharecode=M77FH5XTIH&native=1&v=' + Date.now() + '#view=home';
  private static readonly LOCAL_URL = Index.USE_GLASS
    ? 'resource://rawfile/glass/index.html'
    : 'resource://rawfile/index.html#view=home';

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
    // H5 玻璃 dock / 玻璃版都由页面内自行处理视图切换，不需要原生底栏同步定时器
    if (!Index.USE_H5_DOCK && !Index.USE_GLASS) {
      this.navTimer = setInterval(() => {
        this.syncTabFromWeb();
      }, 400);
    }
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
    // 云端加载卡在 pending 时，仅改 src 绑定不会触发真正的导航，会留下白屏空窗。
    // 用 loadUrl 主动导航，中止未完成的云端加载并强制切到内置离线页。
    try {
      this.controller.loadUrl(Index.LOCAL_URL);
    } catch (error) {
      console.error(`[LimitUpLadder] loadUrl offline failed: ${JSON.stringify(error)}`);
    }
  }

  private syncTabFromWeb(): void {
    try {
      this.controller.runJavaScript(
        "(window.location.hash.match(/view=([^&]+)/)||[])[1] || ''"
      ).then((rawView: string) => {
        const view: string = rawView.replace(/^["']|["']$/g, '').trim();
        const views: string[] = ['home', 'ladder', 'table', 'theme', 'mainline', 'archive'];
        const idx: number = views.indexOf(view);
        if (idx >= 0 && idx !== this.selectedTab) {
          this.selectedTab = idx;
        }
      }).catch(() => {});
    } catch (error) {}
  }

  private applyTabSwitch(index: number): void {
    try {
      const views: string[] = ['home', 'ladder', 'table', 'theme', 'mainline', 'archive'];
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
          .cacheMode(CacheMode.Online) // 不缓存子资源，确保玻璃dock脚本每次加载最新（否则改了不生效）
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
      // H5 玻璃 dock / 玻璃版自绘底栏 → WebView 占满全屏；否则为原生底栏留 58px
      .padding({ top: 0, bottom: (Index.USE_H5_DOCK || Index.USE_GLASS) ? 0 : 58 })

      if (!Index.USE_H5_DOCK && !Index.USE_GLASS) {
        ImmersiveTabBar({
          selectedIndex: $selectedTab,
          onTabChange: (index: number) => {
            this.switchTab(index);
          }
        })
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F7F3EC')
  }
}
