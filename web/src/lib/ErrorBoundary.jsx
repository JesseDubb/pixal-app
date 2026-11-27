// ErrorBoundary.jsx - where a render error stops. Without one, React unmounts
// the whole tree on an uncaught render error: one bad row in the Presets dock
// blanked the entire app. The dock lane wears one, so a
// panel that throws leaves the chat standing; the root wears one as the last
// stop. React already logs the error and its component stack to the console.
import { Component } from "react";
import { ArrowClockwise } from "@phosphor-icons/react";
import { Btn } from "./Btn.jsx";
import { FONT, RADIUS, SPACE, TYPE, W } from "./design-tokens.js";

// In the dock it takes the dock card's shell; at the root it fills the window.
export const CrashNotice = ({ screen = false }) => (
  <div role="alert" style={{
    height: screen ? "100vh" : "100%", boxSizing: "border-box",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
    gap: SPACE[16], padding: SPACE[24], fontFamily: FONT, textAlign: "center",
    ...(screen ? {} : { background: "var(--surfaceSolid)", border: "1px solid var(--border)",
                        borderRadius: RADIUS.surface }),
  }}>
    <span style={{ color: "var(--text)", fontSize: TYPE.h3, fontWeight: W.heading }}>
      Something went wrong
    </span>
    <Btn variant="primary" icon={<ArrowClockwise size={14} weight="bold" />}
      onClick={() => window.location.reload()}>Reload</Btn>
  </div>
);

export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error ? <CrashNotice screen={this.props.screen} /> : this.props.children;
  }
}
