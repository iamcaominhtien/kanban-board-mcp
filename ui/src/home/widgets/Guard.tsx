import { Component, type ReactNode } from 'react';

interface Props {
  /** Drawn in the widget's place once it could not be drawn. */
  fallback: ReactNode;
  /** A change of it has the widget tried again. */
  answer: unknown;
  children: ReactNode;
}

/** One widget that cannot draw what the server sent does not take Home with it. */
export class Guard extends Component<Props, { broken: boolean; answer: unknown }> {
  state: { broken: boolean; answer: unknown } = { broken: false, answer: this.props.answer };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  // not by a new key: that would drop what the widget is in the middle of
  static getDerivedStateFromProps({ answer }: Props, state: { answer: unknown }) {
    return answer === state.answer ? null : { broken: false, answer };
  }

  render() {
    return this.state.broken ? this.props.fallback : this.props.children;
  }
}
