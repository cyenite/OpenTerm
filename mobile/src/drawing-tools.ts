import type { MeridianChart, MeridianDrawingTools } from '@meridian/charts';
import { useEffect, useState } from 'react';

const readers = new Set<() => void>();

// The engine does not echo setDrawingTools through onDrawingToolsChange (a shared desktop rail
// would loop), so the phone's controls are told here.
export function changeDrawingTools(chart: MeridianChart, patch: Partial<MeridianDrawingTools>): void {
  chart.setDrawingTools(patch);
  readers.forEach((read) => read());
}

export function useDrawingTools(chart: MeridianChart): MeridianDrawingTools {
  const [tools, setTools] = useState(() => chart.drawingTools());
  useEffect(() => {
    const read = () => setTools(chart.drawingTools());
    const stop = chart.onDrawingToolsChange(read);
    readers.add(read);
    read();
    return () => {
      stop();
      readers.delete(read);
    };
  }, [chart]);
  return tools;
}
