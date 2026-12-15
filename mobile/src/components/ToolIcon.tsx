import { iconSvg } from '@meridian/charts';

interface ToolIconProps {
  readonly name: string;
  readonly size?: number;
}

// The chart engine's own toolbar glyphs, so a tool looks the same here as on the desktop. The
// markup is the engine's constant icon set, never user data, which is why it is set as HTML.
export function ToolIcon({ name, size = 28 }: ToolIconProps) {
  return <span className="tool-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(name, size) }} />;
}
