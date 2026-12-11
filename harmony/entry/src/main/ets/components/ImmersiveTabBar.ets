import { curves, uiMaterial, window, display } from '@kit.ArkUI';

/**
 * 涨停天梯底部沉浸式导航栏
 *
 * 基于 Gitee joesmith1206/open 的沉浸光感方案改造：
 * - 五个页签：梯队视图 / 清单视图 / 题材视图 / 主线视图 / 归档；
 * - 玻璃背板 + 跟手高亮胶囊 + 弹性形变 + Q 弹回弹；
 * - 去掉系统 Tabs 背板，使用单一容器承载玻璃与胶囊，确保文字始终在 dock 内。
 */
@Component
export struct ImmersiveTabBar {
  @Link @Watch('onSelectedIndexChange') selectedIndex: number;
  onTabChange: (index: number) => void = (index: number) => {};

  @State private indicatorX: number = 0;
  @State private innerWidth: number = 0;
  @State private isDragging: boolean = false;
  @State private navInset: number = 0;
  @State private screenW: number = 0;
  @State private pillScaleX: number = 1;
  @State private pillScaleY: number = 1;

  private readonly tabItems: string[] = ['首页', '梯队视图', '清单视图', '题材视图', '主线视图', '归档'];
  private readonly SIDE_MARGIN: number = 16;
  private readonly BAR_BOTTOM: number = 20;
  private readonly BAR_HEIGHT: number = 58;
  private readonly REST_SCALE: number = 1.12;

  private dragStartX: number = 0;
  private maxDragDist: number = 0;
  private lastMoveTime: number = 0;
  private lastMoveX: number = 0;
  private flingVelocity: number = 0;

  aboutToAppear(): void {
    try {
      this.screenW = this.getUIContext().px2vp(display.getDefaultDisplaySync().width);
      window.getLastWindow(this.getUIContext().getHostContext()).then((win: window.Window) => {
        const area = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
        this.navInset = this.getUIContext().px2vp(area.bottomRect.height);
      }).catch(() => {});
    } catch (error) {
      console.warn(`[LimitUpLadder] tab inset init failed: ${JSON.stringify(error)}`);
    }
  }

  private onSelectedIndexChange(): void {
    if (this.innerWidth > 0 && !this.isDragging) {
      this.indicatorX = this.cellCenter(this.selectedIndex);
    }
  }

  private cellWidth(): number {
    return this.innerWidth / this.tabItems.length;
  }

  private cellCenter(index: number): number {
    return this.cellWidth() * index + this.cellWidth() / 2;
  }

  private activeIndex(): number {
    if (this.cellWidth() <= 0) {
      return this.selectedIndex;
    }
    const raw = Math.round((this.indicatorX - this.cellWidth() / 2) / this.cellWidth());
    return Math.max(0, Math.min(this.tabItems.length - 1, raw));
  }

  private smooth(t: number): number {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  }

  private deformRatio(index: number): number {
    const dist = Math.abs(this.indicatorX - this.cellCenter(index));
    const radius = this.cellWidth() * 0.9;
    return this.smooth(1 - dist / radius);
  }

  private moveIndicator(x: number, curve: ICurve): void {
    this.getUIContext().animateTo({ curve: curve }, () => {
      this.indicatorX = x;
    });
  }

  private setPillScale(x: number, y: number, curve: ICurve, duration?: number): void {
    this.getUIContext().animateTo({ curve: curve, duration: duration }, () => {
      this.pillScaleX = x;
      this.pillScaleY = y;
    });
  }

  private updatePillStretch(totalDistance: number, velocity: number = 0, verticalOffset: number = 0): void {
    const grow = Math.min(0.85, Math.abs(totalDistance) / 55);
    const s = Math.max(this.REST_SCALE, 1 + grow);
    const velRatio = Math.min(1, Math.abs(velocity) / 1.5);
    const flatness = 0.2 * velRatio;
    const yDeform = Math.max(-0.15, Math.min(0.15, -verticalOffset / 200));
    this.setPillScale(s * (1 + flatness), s * (1 - flatness + yDeform), curves.springMotion(0.28, 0.62));
  }

  private resetPillStretch(): void {
    const fast = Math.abs(this.flingVelocity) > 0.6;
    if (fast) {
      const squeezeX = 1 - Math.min(0.35, Math.abs(this.flingVelocity) * 0.3);
      const squeezeY = 1 + Math.min(0.25, Math.abs(this.flingVelocity) * 0.2);
      this.setPillScale(squeezeX, squeezeY, curves.springMotion(0.25, 0.5), 90);
    }
    this.setPillScale(this.REST_SCALE, this.REST_SCALE, curves.springMotion(1.0, 0.7));
  }

  private selectTab(index: number): void {
    const targetX = this.cellCenter(index);
    this.updatePillStretch(Math.abs(targetX - this.indicatorX));
    this.selectedIndex = index;
    this.moveIndicator(targetX, curves.springMotion(0.55, 0.82));
    this.onTabChange(index);
    setTimeout(() => {
      this.resetPillStretch();
    }, 200);
  }

  build() {
    Column() {
      Stack() {
        Column()
          .width(this.innerWidth * 0.9)
          .height(1)
          .backgroundColor('rgba(255,255,255,0.72)')
          .position({ x: this.innerWidth * 0.05, y: 0 })

        Column() {
          Column()
            .width('64%')
            .height(2)
            .borderRadius(2)
            .backgroundColor('rgba(255,255,255,0.62)')
            .position({ x: this.cellWidth() * 0.13, y: 2 })
          Column()
            .width('100%')
            .height('100%')
            .borderRadius(999)
            .linearGradient({
              angle: 135,
              colors: [
                ['rgba(255,255,255,0.00)', 0],
                ['rgba(255,255,255,0.16)', 0.35],
                ['rgba(255,255,255,0.03)', 0.62],
                ['rgba(255,255,255,0.22)', 1]
              ]
            })
            .opacity(this.isDragging ? 0.9 : 0.6)
            .position({ x: 0, y: 0 })
        }
          .width(this.cellWidth() * 0.82)
          .height(this.BAR_HEIGHT - 10)
          .borderRadius(999)
          .backgroundColor(this.isDragging ? 'rgba(10,132,255,0.48)' : 'rgba(10,132,255,0.34)')
          .backgroundBlurStyle(BlurStyle.Thick)
          .border({ width: 1, color: 'rgba(255,255,255,0.72)' })
          .linearGradient({
            angle: 135,
            colors: [
              ['rgba(255,255,255,0.08)', 0],
              ['rgba(255,255,255,0.48)', 0.32],
              ['rgba(255,255,255,0.10)', 0.62],
              ['rgba(255,255,255,0.52)', 1]
            ]
          })
          .shadow({ radius: 24, color: 'rgba(10,132,255,0.48)', offsetX: 0, offsetY: 0 })
          .scale({ x: this.pillScaleX, y: this.pillScaleY })
          .position({ x: this.indicatorX - (this.cellWidth() * 0.82) / 2, y: 5 })

        Row() {
          ForEach(this.tabItems, (item: string, index: number) => {
            Column() {
              Text(item)
                .fontSize(this.activeIndex() === index ? 12 : 10)
                .fontWeight(this.activeIndex() === index ? FontWeight.Bold : FontWeight.Medium)
                .fontColor(this.activeIndex() === index ? '#0A84FF' : '#5F5B55')
                .scale({ x: 1 + 0.12 * this.deformRatio(index), y: 1 + 0.12 * this.deformRatio(index) })
                .translate({ y: -2 * this.deformRatio(index) })
            }
            .layoutWeight(1)
            .height('100%')
            .justifyContent(FlexAlign.Center)
            .onClick(() => {
              this.selectTab(index);
            })
          }, (item: string) => item)
        }
        .width('100%')
        .height(this.BAR_HEIGHT - 10)
        .position({ x: 0, y: 5 })
      }
      .width('100%')
      .height(this.BAR_HEIGHT)
      .borderRadius(0)
      .backgroundColor(this.isDragging ? 'rgba(255,255,255,0.36)' : 'rgba(255,255,255,0.24)')
      .backgroundBlurStyle(this.isDragging ? BlurStyle.Thin : BlurStyle.Thick)
      .linearGradient({
        angle: 135,
        colors: [
          ['rgba(255,255,255,0.42)', 0],
          ['rgba(255,255,255,0.06)', 0.42],
          ['rgba(160,210,255,0.26)', 1]
        ]
      })
      .systemMaterial(this.isDragging ? undefined :
        new uiMaterial.ImmersiveMaterial({
          style: uiMaterial.ImmersiveStyle.THICK,
          applyShadow: true,
          interactive: true,
          lightEffect: { color: Color.White }
        })
      )
      .onAreaChange((_o: Area, n: Area) => {
        const w = Number(n.width);
        if (w > 0 && Math.abs(w - this.innerWidth) > 0.5) {
          this.innerWidth = w;
          if (!this.isDragging) {
            this.indicatorX = this.cellCenter(this.selectedIndex);
            this.pillScaleX = this.REST_SCALE;
            this.pillScaleY = this.REST_SCALE;
          }
        }
      })
      .gesture(
        PanGesture({ direction: PanDirection.All })
          .onActionStart(() => {
            this.isDragging = true;
            this.dragStartX = this.indicatorX;
            this.maxDragDist = 0;
            this.lastMoveX = this.indicatorX;
            this.lastMoveTime = Date.now();
            this.flingVelocity = 0;
          })
          .onActionUpdate((event: GestureEvent) => {
            if (!this.isDragging || this.innerWidth <= 0) {
              return;
            }
            let target = this.dragStartX + event.offsetX;
            const minC = this.cellCenter(0);
            const maxC = this.cellCenter(this.tabItems.length - 1);
            target = Math.max(minC, Math.min(maxC, target));
            this.moveIndicator(target, curves.responsiveSpringMotion(0.32, 0.6));

            const now = Date.now();
            const dt = now - this.lastMoveTime;
            if (dt > 0) {
              this.flingVelocity = (target - this.lastMoveX) / dt;
            }
            this.lastMoveX = target;
            this.lastMoveTime = now;

            const curDist = Math.abs(target - this.dragStartX);
            this.maxDragDist = Math.max(this.maxDragDist, curDist);
            this.updatePillStretch(this.maxDragDist, this.flingVelocity, event.offsetY);
          })
          .onActionEnd(() => {
            this.isDragging = false;
            const idx = this.activeIndex();
            this.selectedIndex = idx;
            this.moveIndicator(this.cellCenter(idx), curves.springMotion(0.32, 0.6));
            this.resetPillStretch();
            this.onTabChange(idx);
          })
      )
    }
    .width('100%')
    .padding({ left: 0, right: 0 })
    .margin(0)
  }
}
