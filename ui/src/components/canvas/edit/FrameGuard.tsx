import { Component, type ReactNode } from 'react';

/** Keeps a fault while a frame is edited from taking the whole canvas away: the frame is left, the rest stays. */
export class FrameGuard extends Component<{ children: ReactNode; onFault: () => void }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error: Error) {
    console.error('Editing a frame failed', error);
    this.props.onFault();
  }

  render() {
    return this.state.broken ? null : this.props.children;
  }
}
