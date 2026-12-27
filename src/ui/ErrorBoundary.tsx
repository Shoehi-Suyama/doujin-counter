import { Component, type ReactNode } from 'react';

/** 想定外の例外でも白い画面のままにせず、記録を残したまま復帰できるようにする */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="boot">
        <p>画面の表示で問題が起きました。販売記録は保存されています。</p>
        <button type="button" className="btn primary" onClick={() => location.reload()}>カウンターに戻る</button>
      </div>
    );
  }
}
