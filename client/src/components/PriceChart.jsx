import { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts';
import { palette } from '../theme';
import { useThemeMode } from '../store';

/**
 * Candlestick + volume chart (TRD-CHRT01 / VWR-CHRT01).
 * `type="line"` renders a compact area chart for dashboards and hero panels.
 */
export default function PriceChart({ candles = [], type = 'candlestick', height = 380, showVolume = true }) {
  const ref = useRef(null);
  const chartRef = useRef(null);
  const { mode } = useThemeMode();

  const option = useMemo(() => {
    const dark = mode === 'dark';
    const axisColor = dark ? palette.neutral[700] : palette.neutral[200];
    const textColor = dark ? palette.neutral[400] : palette.neutral[600];
    const times = candles.map((c) => new Date(c.openTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

    const base = {
      animation: false,
      backgroundColor: 'transparent',
      grid: showVolume
        ? [
            { left: 8, right: 58, top: 16, height: '62%', containLabel: true },
            { left: 8, right: 58, top: '76%', height: '16%', containLabel: true },
          ]
        : [{ left: 8, right: 8, top: 12, bottom: 8, containLabel: true }],
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross', label: { backgroundColor: palette.primary[700] } },
        backgroundColor: dark ? '#181A21' : '#fff',
        borderColor: axisColor,
        textStyle: { color: dark ? palette.neutral[50] : palette.neutral[800], fontFamily: 'Inter' },
      },
      textStyle: { fontFamily: 'Inter' },
    };

    if (type === 'line') {
      return {
        ...base,
        xAxis: { type: 'category', data: times, axisLine: { lineStyle: { color: axisColor } }, axisLabel: { color: textColor, fontSize: 10 }, boundaryGap: false },
        yAxis: { type: 'value', scale: true, position: 'right', splitLine: { lineStyle: { color: axisColor, type: 'dashed' } }, axisLabel: { color: textColor, fontSize: 10 } },
        series: [
          {
            type: 'line',
            data: candles.map((c) => c.close),
            smooth: true,
            symbol: 'none',
            lineStyle: { width: 2, color: palette.primary[600] },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(0, 131, 248, 0.35)' },
                { offset: 1, color: 'rgba(0, 131, 248, 0.02)' },
              ]),
            },
          },
        ],
      };
    }

    return {
      ...base,
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      xAxis: [
        { type: 'category', data: times, axisLine: { lineStyle: { color: axisColor } }, axisLabel: { color: textColor, fontSize: 10 }, boundaryGap: true },
        ...(showVolume
          ? [{ type: 'category', gridIndex: 1, data: times, axisLabel: { show: false }, axisLine: { lineStyle: { color: axisColor } } }]
          : []),
      ],
      yAxis: [
        {
          type: 'value',
          scale: true,
          position: 'right',
          splitLine: { lineStyle: { color: axisColor, type: 'dashed' } },
          axisLabel: { color: textColor, fontSize: 10 },
        },
        ...(showVolume
          ? [{ type: 'value', gridIndex: 1, scale: true, position: 'right', splitLine: { show: false }, axisLabel: { color: textColor, fontSize: 9 } }]
          : []),
      ],
      dataZoom: [
        { type: 'inside', xAxisIndex: showVolume ? [0, 1] : [0], start: 55, end: 100 },
      ],
      series: [
        {
          name: 'OHLC',
          type: 'candlestick',
          data: candles.map((c) => [c.open, c.close, c.low, c.high]),
          itemStyle: {
            color: palette.success[500],
            color0: palette.danger[500],
            borderColor: palette.success[500],
            borderColor0: palette.danger[500],
          },
        },
        ...(showVolume
          ? [
              {
                name: 'Volume',
                type: 'bar',
                xAxisIndex: 1,
                yAxisIndex: 1,
                data: candles.map((c) => ({
                  value: c.volume,
                  itemStyle: { color: c.close >= c.open ? 'rgba(16,185,129,0.45)' : 'rgba(239,68,68,0.45)' },
                })),
              },
            ]
          : []),
      ],
    };
  }, [candles, type, mode, showVolume]);

  useEffect(() => {
    if (!ref.current) return undefined;
    chartRef.current = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    const onResize = () => chartRef.current?.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, true);
  }, [option]);

  return <div ref={ref} style={{ width: '100%', height }} />;
}
