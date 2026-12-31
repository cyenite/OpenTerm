# Trading

This guide covers the Trading workspace: quotes, charts, chart layouts, orders and trading directly
from the chart.

## Market Watch

Market Watch lists live bid and ask prices, the spread and the time of the last quote.

- **Add a symbol:** type its name in the **+ click to add** row and press Enter, or open
  **Symbols…** (Ctrl+U) to browse every symbol your broker offers.
- **Show a symbol on the active chart:** click it.
- **Open an order:** double-click a symbol in Trade mode.
- **Hyperliquid markets:** the **+ click to add** row also finds Hyperliquid perpetuals and spot pairs,
  with a **Data only** tag, even while you are logged out. Their rows show live prices, today's change
  (since midnight UTC) and the sparkline. They never trade: New Order, Depth of Market and
  Specification are off in their menu.
- **Open a chart:** right-click a symbol and choose **Chart in New Layout**, or drag it onto a chart to
  show it there.
- **Symbol details:** select a symbol and switch to the **Details** tab, or choose
  **Specification…** from its context menu. Both show contract size, volume limits, swaps and trading
  hours.
- **Symbol sets:** type a name in the set field and choose **Save** to store the visible symbols.
  Choose **Load** to show a saved set again, or **×** to delete it. Sets belong to the account they
  were saved on.

## Arranging the panels

Market Watch, the Data Window, the Navigator and the Trade Assistant sit in docks on either side of
the charts, and the Toolbox sits below them.

- **Resize:** drag the edge between a dock and the charts, the line between two stacked panels, or
  the line above the Toolbox. Double-click a line to reset it. With a line focused, the arrow keys
  move it too.
- **Move a panel to the other side:** drag its title bar across the charts and drop it on the
  highlighted side, click the arrow beside its **×**, or right-click its title bar and choose
  **Dock Left** or **Dock Right**.

To make everything larger or smaller, zoom the interface with **Ctrl+=** and **Ctrl+−** (Cmd on
macOS), or **View → Zoom**; **Ctrl+0** returns to 100%. The level is kept when OpenTerm restarts.

Sizes and sides are kept when OpenTerm restarts. If the window becomes too short, the Toolbox gives
way so the charts stay at least 120 pixels tall. In analysis mode the watchlist and Data Window always
sit on the right.

## Charts

### Timeframes and chart types

All 21 MetaTrader 5 timeframes are available from the toolbar's timeframe menu and the chart's
context menu. Nine come directly from the broker (M1, M5, M15, M30, H1, H4, D1, W1, MN1). The others
are built from real broker bars, aligned to the broker's trading day. Gaps in the data stay as gaps.

The toolbar shows your favourite timeframes as buttons, M1, M5, M15, M30, H1, H4 and D1 to begin
with. Click the star beside a timeframe in either menu to add it to the toolbar or take it off; the
chart's current timeframe always shows. To switch without the mouse, click a chart and type the
timeframe, as in TradingView: the first digit opens a box with what you type, and Enter switches the
chart (Escape cancels). A number is minutes (`15`, `240`); `s`, `h`, `D`, `W` and `M` after it mean
seconds, hours, days, weeks and months (`5s`, `4h`, `1D`, `1W`, `1M`). In the box, MetaTrader names
(`M15`, `H4`, `MN1`) work too.

Seconds timeframes (S1, S5, S15 and S30) are in the same lists. MetaTrader
does not provide seconds bars or past ticks, so OpenTerm builds them from the bid quotes it receives,
with the number of ticks as the volume. A seconds chart therefore starts from the first quote
OpenTerm received for that symbol, and it says so until two bars exist. OpenTerm keeps the last
four hours of seconds history per symbol while it runs, for symbols in Market Watch or open in a
chart. Closing OpenTerm or switching accounts starts the history again.

Switch between bar, candlestick and line charts with Alt+1, Alt+2 and Alt+3. Hollow candles, area,
baseline and Heikin Ashi charts are on the toolbar and in the **Charts** menu.

Charts are drawn by Meridian, OpenTerm's own chart engine. Drag the chart to scroll; scrolling back
loads older history. The mouse wheel zooms as TradingView does: a little per notch, keeping the latest
bar in place (hold Ctrl to zoom around the pointer), down to two bars across the chart. Drag the price
axis to rescale it (double-click it to return to automatic scaling), drag the time axis to change the
bar spacing (left spreads the bars, right squeezes them), and drag the boundary between panes to resize
them. Point at the chart for the zoom and reset buttons at its lower right; reset (Alt+R) returns to the
latest bars and automatic scaling. Type a letter on a chart to search for a symbol to show on it. The last price with the bar countdown, the ask line and each study's
latest value sit on the price axis.

Right-click the price axis to choose a regular, percent, indexed (to 100) or logarithmic scale, to
invert it, or to turn automatic scaling back on. Right-click the chart for a short menu, as in TradingView:
**Reset Chart View**, **Copy Price** and **Paste**; **Add Alert** at the price under the pointer and
**Trading** at it; **Object Tree** and **Remove** (drawings or indicators); the chart's own **Theme**
and, in a multi-chart layout, **Layout** (maximise, move the chart, apply its indicators to the
others); and **Settings…**. Everything else is on the chart bar and the menus. Chart Settings sets the candle body, border and wick
colours, what the status line shows (including indicator names and values), the scale mode, the last-price line and label, the countdown, the
right margin, the background, grid, crosshair and the symbol watermark. Settings are saved with the
chart and with its templates; colours you leave unchanged follow the theme.

When a tab shows several charts, the others mirror the crosshair at the same time (and price, on the
same symbol). See [Chart layouts](#chart-layouts) for this and the other sync options.

### Time zone, clock and sessions

The strip under the charts shows the market sessions and the time in your charts' zone.

- **Time zone:** click the clock and pick a city, **This computer**, **UTC** or **Broker time**. Search
  by city, region or offset, such as "UTC+2". The choice covers every chart and is also in
  **Settings → Chart**. **Broker time** shows times as the broker sends them: the server's clock on
  MetaTrader 5, UTC on cTrader and on data feeds.
- **Sessions:** the text names the open session that closes first, or the next one to open. Click it for
  Sydney, Tokyo, London and New York with their opening and closing times.

Only the times printed on charts, in the Data Window and in replays change. Daily and longer bars keep
their date, and trade lists, reports and backtests stay in broker time. **View → Sessions and Clock**
hides the strip; backtests do not show it.

### Chart tools

- **Undo and redo** (Ctrl+Z and Ctrl+Y, or the arrows in the analysis top bar) step back through
  changes to drawings and indicators.
- **Object tree** (the button at the bottom of the drawing toolbar, or the top bar) lists the chart's
  indicators and drawings. Click a drawing to select it, double-click for its settings, and use the
  row's buttons to hide, lock or remove it.
- **Bar replay** (**Replay** in the top bar) hides the later bars. Click
  a bar on any chart to start from, then use the replay bar under the charts to play (Shift+Down),
  step forward (Shift+Right), change the speed or pick another start (a date, the first available
  bar or a random one). **Exit Replay** goes back to live charts. Indicators and drawings work as
  usual while replaying.
  - In a multi-chart layout every chart replays on one clock by default, so each shows only what had
    happened by the replay time. The menu beside **Replay** switches to replaying the active chart
    alone.
  - Each step moves the clock by the **update interval**, by default the shortest timeframe in the
    layout. Charts on longer timeframes show their current bar forming step by step, built from bars
    of the update interval. Where the broker's history at that interval does not reach back far
    enough, the forming bar stays hidden until it is complete.
  - A chart with no history at the replay time stays live, and the replay bar says so.
  - A replaying chart does not trade, because an order would still fill at the live price, not the
    one on screen. Its One-Click panel, Risk Order tool, position and order line dragging, close
    buttons and context menu **Trading** submenu are off, and **New Order** (F9) is refused while it
    is the active chart; each says "Trading is off while this chart replays". Charts outside the
    replay, Market Watch and the Toolbox still trade. To trade on past bars, start a
    [backtest](backtesting.md): it hides later bars like replay does, with a simulated account you
    trade with risk-sized lines on the chart.
### Indicators

Add an indicator from **Insert → Indicators**, the **Indicators** button on the chart bar (or `/`), or
by clicking it in the Navigator. Indicators come in two groups:

- **MetaTrader 5:** MetaTrader's own formulas: Moving Average (simple or exponential), Bollinger
  Bands, Ichimoku Kinko Hyo, Parabolic SAR, ADX Wilder, RSI, Stochastic, CCI, Momentum, Rate of
  Change, Williams %R, MACD, Average True Range, On Balance Volume and Money Flow Index.
- **Trend & Overlays** and **Oscillators & Volume:** Meridian's 86 further studies, among them EMA,
  DEMA, TEMA, Hull, KAMA and volume-weighted moving averages, VWAP, SuperTrend, Ichimoku Cloud,
  Keltner and Donchian channels, Williams Alligator, ZigZag, fractals, pivot points, Stochastic RSI,
  Aroon, ADX, TTM Squeeze, Vortex, Fisher Transform, Schaff Trend Cycle, Klinger and the Ultimate
  Oscillator.

An indicator starts with its default settings. Hover over its legend row and use **Settings** to change
them (or double-click the row), **Hide** to hide it or **Remove** to remove it. **Remove → Indicators** in the chart's context menu
removes them all. Volume-based indicators use tick volume.

**Your own Pine scripts.** Open Indicators, then **My scripts**. **New script** opens an editor with a
small script to start from, **Create with AI** writes one from your description, and **Import script** takes a TradingView link or pasted code. OpenTerm
runs Pine Script v5 and v6 indicators, not strategies.

- The editor checks the script each time you pause, underlines what it finds and lists it under the code
  with what to do about it. Click a problem to go to its line. Where the fix is clear there is a button for
  it, and **Apply fixes** does them all. Ctrl+Z takes a fix back. An **Error** has to be fixed before the script can be saved. A **Warning**
  does not: a built-in OpenTerm does not know, a drawing it cannot show yet, or a trial run on sample
  prices that stopped. The checks run on your computer.
- **Create with AI** (desktop app) asks what the indicator should show and has your AI agent write it.
  OpenTerm runs the script to check it and sends errors back to the agent, up to three tries. You see the
  code and the agent's notes first; **Use this script** puts it in the editor.
- **Fix with AI** sends the script, its problems and anything you add to your agent, and shows the changes it
  suggests. Nothing changes until you press **Use this version**. When the script has no problems the button
  is **Change with AI**: say what should be different.
- Your code goes to the AI agent only when you press one of these. Read what an agent wrote before you trade
  on it: the check finds errors in the code, not mistakes in the idea.
- **Save** (Ctrl+S) keeps the script. **Save and add to chart** also puts it on the active chart.
- The script is listed under the name in its `indicator()` line. Change that line to rename it.
- To change a saved script, point at its row and press the pencil. Charts that show it update when you
  save, and keep the settings you changed.
- A script from TradingView is never changed. Saving your edit makes a copy of your own.

Charts made with versions before Meridian keep their indicators, which now use the MetaTrader 5
group.

### Drawing objects

The toolbar and **Insert → Objects** provide the common tools: horizontal and vertical lines,
trendlines, horizontal rays, rectangles and Fibonacci retracements. In analysis mode (or with
**Drawing Toolbar** on in trade mode) the drawing toolbar runs down the left of the chart area, with
one toolbar for all the charts of a layout, as in TradingView. The tool you pick goes on whichever
chart you click, and the magnet, lock and hide switches apply to every chart; remove and the object
tree act on the active chart. It has 82 tools in six groups: trend lines, channels and
pitchforks; Fibonacci and Gann tools; chart patterns, Elliott waves and cycles; long and short
positions, volume profiles and measurers; brushes, arrows and shapes; and text and notes. Each group
button shows the tool you last used from it; the arrow beside it opens the full list, where the star
adds a tool to the favourites bar above the chart. Below the groups are the measure and zoom tools,
the magnet (while you draw or move an anchor, the crosshair and the anchor snap to the bar's open,
high, low or close: always with the strong magnet, within 50px with the weak one), stay in drawing mode, lock,
hide and remove.

Click to place each anchor, or press and drag for two-point tools. Polylines and paths end with a
double-click. A right-click or Escape puts the tool away. The brush and highlighter stay on until you
do that or pick another tool; the others go back to the cursor after one drawing, unless Stay in Drawing
Mode is on. The highlighter comes in widths from 8 to 96 px, and a single click with it leaves a dot of
that size. Shift-click an empty part of the chart to measure. Hold **Shift** while you place or drag
a point of a line to keep it level, upright or at 45 degrees to the point before it (the magnet is
ignored while Shift is down), or while you drag a whole object to move it only sideways or only up and
down. Hover an object to see its handles and drag them straight away (a
rectangle also has handles on its sides). An object's background fill, such as the inside of a channel,
rectangle or circle, does not pick it up: dragging there moves the chart, so a big zone drawn on a higher
timeframe never gets in the way on a lower one. Grab its lines instead. Select an object to move it, or change its colour, width and
style from the bar that appears above the chart; Ctrl+click adds objects to the selection and Ctrl+drag
on the chart selects every object with a point in the box, so several move, copy and delete together; double-click it for all its
settings. The settings come in tabs: **Style**, **Levels** (for Fibonacci, Gann and pitchfork tools,
each level with its own value, colour and visibility), **Text**, **Coordinates** and **Visibility**,
which chooses the timeframes the object shows on. Double-clicking a text object edits its text in
place: Enter keeps it, Shift+Enter starts a new line and Escape cancels.

Right-click an object to copy it (Ctrl+C), clone it, change its stacking order, lock, hide or remove
it. Ctrl+V pastes a copied object, also into another chart. Delete removes the selected object.
**Objects List…** (Ctrl+B) edits anchor coordinates and deletes objects.

### Themes

**View → Theme** chooses a theme for the whole window, charts included. The dark themes are Meridian
Dark, Meridian Midnight, Tokyo Night, Catppuccin Mocha, Nord, Dracula, Rosé Pine, Gruvbox Dark,
Kanagawa and GitHub Dark Dimmed; the light ones are Meridian Light, Catppuccin Latte, Solarized
Light, Rosé Pine Dawn and GitHub Light. **Match System** follows your operating system's light or
dark setting between Meridian Dark and Light. Themes replace MetaTrader's chart colour schemes.

**Settings → Appearance** has the whole gallery: the eight featured themes, then every other one
under **Dark** and **Light**, with a field to find a theme by name. It adds One Dark, Solarized Dark,
Everforest, Ayu, Night Owl, Material Palenight, SynthWave '84, Cobalt2, Catppuccin Macchiato,
Horizon, Moonlight, Poimandres, Gruvbox Light, Tokyo Night Light, Kanagawa Lotus, One Light, Nord
Light and five of OpenTerm's own (Phosphor, Slate, Ember, Ledger, Porcelain). These are picked in
Settings only; the menus keep the short list.

A chart can also have a theme of its own: right-click it and choose one under **Theme**. Besides the
window themes, that menu has chart themes: Classic, Aurora, Amber Terminal, Colour-blind Safe (blue
for up, orange for down), Ink (grey and black, for printing), Daylight and High Contrast. Charts you
open afterwards start with the same theme, including after a restart. **Match Application** puts
the chart back on the window's theme. Choosing a theme this way resets the chart's own colours from
Chart Settings, so the theme shows in full.

### Profiles, templates and images

- **File → Profiles** saves the set of open charts and their layout.
- **Charts → Templates** saves a chart's indicators, drawings and appearance, so you can apply them to
  another symbol.
- **Charts → Save Chart Image…** (or the camera on the chart bar) exports a PNG of the chart.

### Watchlists and workspaces

Each workspace remembers its watchlist. Pick a list from the menu at the top of the watchlist panel and
it comes back whenever you return to that workspace. A workspace that has no list yet opens the one
with the same name, such as an **Indices** list for an **Indices** workspace, or keeps the list on
screen. The choice is saved on this computer and does not sync.

### Analysis mode

**View → Analysis Mode** (Ctrl+Shift+A), or the analysis button on the toolbar, turns the window into
a chart-first layout for studying the market: a top bar with symbol search, timeframes, chart types,
indicators and alerts, drawing tools on a rail down the left, and the watchlist on the right.

Analysis mode removes everything that places or changes trades: the order ticket and F9, One-Click
trading, the risk planner, Depth of Market, the Toolbox and the trading items in chart and Market
Watch menus. Your account stays connected, and copiers, the Signal API and automation keep running.
The top bar shows when any of them are active. In this mode, clicking a symbol in the watchlist or
moving through it with the arrow keys shows that symbol on the active chart.

Open positions and pending orders are hidden by default. Turn on **Show Positions** in the top bar,
or **View → Show Positions in Analysis**, to draw them on the charts. They are read-only: you cannot
drag or close them until you return to trading. Ctrl+Shift+A, or **Trading** in the top bar,
switches back. The terminal reopens in whichever mode you left it in.

### Hyperliquid charts

You can chart any Hyperliquid perpetual or spot market, whichever broker you are logged in to, and
also while logged out. Type its name in the chart's **Symbol search** (or type a letter on the chart):
Hyperliquid markets are listed after your broker's matching symbols, under the **Hyperliquid**
category, with a **Data only** tag. Spot pairs show their tokens' names, such as HYPE/USDC.

These charts are for analysis only and never trade, because your broker may not offer the market.
On a Hyperliquid chart, New Order, F9, the Risk Order tool, One-Click trading, Depth of Market, price
alerts and the chart menu's Trading items are turned off, and the Trade Assistant says why. Orders sent
any other way (the Signal API, copier or automation) are refused too. Indicators, drawings, layouts
and sync work as on any chart.

Hyperliquid keeps the latest 5,000 candles of each timeframe, so history ends there. Timeframes it does
not offer (such as M2 or H6) are built from smaller candles and reach back less far. Seconds
timeframes are not available.

### Synthetic symbols

A synthetic symbol is worked out from other symbols' prices. OpenTerm comes with:

- **Currency indexes:** DXY (US dollar, with the ICE weighting), EURX (euro, with the weights of the
  former ICE index), and GBPX, JPYX, CHFX, CADX, AUDX and NZDX, which weigh the seven other major
  currencies equally and stood at 100 on 2 January 2025.
- **Ratios and spreads:** XAUXAG, XAUOIL, BRENTWTI, NQES, SPXXAU, ETHBTC and BTCXAU.

Find them in any symbol search, under **Synthetics**. If your broker lists its own DXY, that one is
used when you type DXY in a watchlist.

To make your own, choose **Tools → Synthetic Symbols…**, then **New symbol**. Give it a name and a
formula:

| Formula | What it is |
| --- | --- |
| `XAUUSD / EURUSD` | Gold in euros |
| `UKOIL - USOIL` | A spread |
| `0.5 * EURUSD + 0.5 * GBPUSD` | A weighted basket |

Formulas take `+ - * / ^`, brackets, and `abs`, `sqrt`, `ln`, `log10`, `exp`, `min` and `max`. Put a
name with spaces or dashes in quotes. A formula can use other synthetic symbols. The dialog says what
is wrong with a formula and shows its last hourly close when it works.

Good to know:

- They are for analysis only and cannot be traded. Indicators, drawings and price alerts work.
- Prices come from your broker if it offers every symbol in the formula, otherwise from the OpenTerm
  Feed. If neither has them all, the chart and the watchlist name what is missing.
- Opens and closes are exact. Highs and lows of past bars are close estimates, because the symbols do
  not reach theirs at the same moment.
- A symbol with no price for up to an hour is held at its last one. After that its market counts as
  closed and no bar is drawn.
- There are no seconds charts, and no weekly or monthly ones when prices come from the OpenTerm Feed.
- OpenTerm Charts on a phone shows them too, in watchlists, the market search and charts, with your
  desktop drawings. Your own symbols get there by signing in to the same OpenTerm account on both.
  Their formulas can be read on the phone but only changed on the desktop, prices always come from the
  OpenTerm Feed, and price alerts on them are not available there.

## Chart layouts

Each layout in the layout bar below the charts holds 1 to 16 charts, with their drawings, indicators
and settings, as in TradingView. Click the layout setup button next to the symbol search to choose how
many charts it shows and how they are arranged.

| Action | How |
|---|---|
| Switch layouts | Click a layout in the layout bar |
| New layout | **+** in the layout bar or the toolbar, or **Window → New Layout**: **Blank Layout** opens the active chart's symbol on its own, **Copy of …** copies an open layout with all its charts, drawings, indicators and settings. Right-click a layout and choose **Duplicate Layout** to copy that one |
| Close a layout | The **×** on it, or middle-click it |
| Choose the active chart | Click it, or press **Tab** and **Shift+Tab** to move between charts in reading order |
| Resize charts | Drag the line between two charts. **Shift**+drag moves the matching lines too; double-click resets |
| Maximise a chart | **Alt+Enter**, or **Layout → Maximize Chart** in the chart menu. Press it again, or choose any layout, to restore |
| Swap charts | Right-click a chart and choose **Layout → Move Chart Forward** or **Move Chart Back** |
| Close a chart | **File → Close** or Ctrl+F4. The layout steps down to fit the charts left |

Switching to a smaller layout hides the extra charts rather than closing them, and a larger layout
brings them back before adding copies of the active chart. Each layout remembers its own divider
positions.

### Sync in layout

The switches under **Sync in layout** (in the layout button, the **Window** menu or a chart's menu)
apply to the current tab:

| Sync | What it does |
|---|---|
| Symbol | Changing the symbol of one chart changes the others |
| Interval | Changing the timeframe of one chart changes the others |
| Crosshair | The other charts show the crosshair at the same time, and at the same price on the same symbol. On by default |
| Time | Clicking the active chart scrolls the others to that moment. The click that makes a chart active moves nothing |
| Date Range | The other charts show the same dates as the chart you scroll or zoom. Clicking another chart moves nothing |

With symbol or interval sync on, a link button appears in the bottom right corner of each chart. Put
charts in a coloured **sync group** there to sync only within the group; charts outside any group sync
with each other.

### Drawings on your phone

Signed in to the same OpenTerm account, the phone layout and the phone apps show the drawings of your
desktop workspaces: all of them, or those of the workspace you open under **Markets → Workspaces**.

- Change or remove them there as you would your own, on the chart or under **On this chart → Drawings**.
  The same drawing changes on your computer. **Undo** puts a removed one back in its workspace.
- **Clear** removes every drawing on the market. It asks first when some are from your workspaces.
- You can draw on several devices at once, or offline. Each drawing syncs by itself, and changes to different
  parts of one drawing are combined. If two devices changed the same part, the newer change to the drawing stays.
- An alert set on a workspace drawing from the phone waits at its price and does not move with it.

### Sync drawings

The link button in the chart toolbar sets where new drawings go: **This Layout** (the default) shows
them on every chart of the same symbol in the layout, **All Layouts** on every chart of the symbol in
every layout, and **Off** keeps them on the chart they were drawn on. A blank layout starts without the
drawings of the other layouts (except **All Layouts** ones); copy a layout to take its drawings along.

Layouts, their arrangements, sizes and sync settings are saved with your profile and restored when OpenTerm starts.
Charts saved by earlier versions open as one layout each, or as one multi-chart layout if they were floating windows.

### Picture in picture

A chart tab can leave the main window for its own window that stays on top of other applications,
with its whole layout. Use it to put tabs on other monitors, or to keep watching while you work
elsewhere or with OpenTerm minimised.

- **Pop a tab out:** drag it out of the tab bar and release it anywhere else; it opens in Lite.
  Or right-click the tab and choose **Picture in Picture: Lite** or **Full**.
- **Lite** shows the tab's charts alone, with their position and order lines, for monitoring: no
  title bar, toolbar, drawing tools or trading panels, and drawings are locked. Point at the top
  edge for a slim strip with the tab handle and buttons for Full mode and returning the tab; drag
  the strip to move the window. It stays until you move down onto the charts or leave the window.
  Right-click a chart for a short menu (timeframes, chart type, theme, reset view and the window
  commands), and type a timeframe or a symbol to switch it, as in the main window. Menus stay inside the
  window, however small, and scroll when they are taller than it.
- **Full** adds a toolbar for the tab (symbol, layout setup, timeframes, chart type, indicators, undo,
  object tree and chart settings), the drawing toolbar and the trading panels. The window has no
  title bar either: drag it by an empty part of the toolbar. Menus and dialogs opened from it, such
  as Indicators or a new order, appear in that window.
- **Put it back:** drag the window's tab handle (the tab's name with the dots, at the top of the
  window) onto the main window's tab bar, where it lands in front of the tab you drop it on. Or
  right-click the tab in the tab bar and choose **Return to Main Window**, or close the window.

While a tab is out, the tab bar still lists it, greyed with a window mark; clicking it brings its
window forward. Everything you change in the window is saved on the tab. Windows are not reopened
the next time OpenTerm starts. On Linux with Wayland, a dragged-out tab opens where the system
places new windows rather than where you released it.

## Placing orders

Press **F9**, choose **New Order** on the toolbar, or right-click a chart and choose **Trading**.

### Market orders

Choose the symbol and volume, and optionally a stop loss and take profit. Then choose **Sell by
Market** or **Buy by Market**. The broker fills the order at the current price, so the fill price can
differ from the price shown when prices move quickly.

### Pending orders

Switch the order type to **Pending**. Choose Buy Limit, Sell Limit, Buy Stop, Sell Stop, Buy Stop
Limit or Sell Stop Limit, then set the price and an optional expiry.

Right-clicking a chart offers the pending orders that make sense at the price under the pointer. For
example, below the current price it offers **Buy Limit at 1.0850** and **Sell Stop at 1.0850**.

### Risk-based orders

Switch the order dialog to **Risk-based** to size the order from the money you are willing to lose.
See [Risk and automation](risk-and-automation.md#risk-based-orders).

### Trade Assistant

**View → Trade Assistant** opens a panel, docked on the right by default, for trading the active
chart's symbol without opening a dialog. It follows whichever chart is active.

- **Trade:** set the risk (a share of equity or balance, or an amount of money), the stop loss in
  pips, points or price, and the take profit as multiples of the stop (R). Enter several, such as
  `1, 2, 3`, to take profit in parts. The panel shows the volume, entry, stop, targets and money at
  risk for a sell and a buy side by side, and the **Sell** and **Buy** buttons place the order at
  once. Choose **Limit** or **Stop** to place a pending order at the entry price instead.
  **Plan on chart…** starts the chart's risk planner, which shares the same risk setting.
- **Lines on chart:** every chart of the symbol shows the plan for the side chosen here (**Buy** or
  **Sell**, or **Off**) as a position box on the right part of the chart, apart from your open
  trades: a red zone from the entry to the stop loss, a green zone to the targets, and dotted lines
  for the entry with its volume, the stop loss with the money at risk, and each target with its R. Drag the stop or a target to change the
  plan; the stop distance, the R and the volume follow. For a limit or stop entry, drag the entry
  line too.
- **Close:** close every position, the profitable or losing ones, the buys or sells, delete pending
  orders or move stops to break-even, for this symbol or for all symbols. **Close in parts** closes a
  share of each position, in the symbol's volume steps, and never leaves less than the minimum
  volume open.
- **Manage:** break-even after the first target or at a set R, a trailing stop and hidden stops for
  trades placed from the panel, and the commission counted inside the risk.

The Trade Assistant is hidden in analysis mode, and its buttons are off while the active chart
replays.

### Order results

Every request is reported in the dialog and in the Journal with the broker's return code. If the
connection drops before the broker confirms an order, OpenTerm reports the outcome as unknown. It
never re-sends the order automatically, so check **Toolbox → Trade** before trying again.

## Managing open positions

Open positions and pending orders are listed in **Toolbox → Trade**. The summary row shows balance,
equity and floating profit.

- **Double-click** a position to open the position dialog.
- **Right-click** a position to close it, close it by an opposite position, modify it, manage it or
  reverse it. Bulk actions such as **Close All Positions** and **Close Losing** are also there.
- **Click the ×** at the end of a row to close a position immediately.

### The position dialog

- **Summary:** side, symbol and volume, time open, open and current price, profit and points.
- **Stop loss and take profit:**
  - Enter each level as a price, a distance in points, or an amount of money. Each field shows the
    money and points at that level.
  - **Break-even** moves the stop to the open price once the trade is in profit.
  - **1R**, **2R** and **3R** set the take profit at one, two or three times the stop distance.
  - Below the fields, the dialog shows the risk to reward ratio and the share of your balance at risk.
- **Close:**
  - Choose the share to close with the slider, the volume field or the **25%**, **50%**, **75%** and
    **All** buttons.
  - The close button shows the price and the profit or loss you will realise.
- **Shortcuts:** trailing stop and partial targets, close by an opposite position, reverse, and add
  to the position.

## Trading from the chart

Open positions and orders are drawn on the chart:

| Line | Shows |
|---|---|
| Entry (grey) | Side, volume and live floating profit, with a **×** to close the position |
| Stop loss (red) | The loss if the stop is hit |
| Take profit (green) | The profit if the target is hit |
| Pending order (orange) | Order type and volume, with a **×** to cancel the order |

- **Move a stop loss or take profit:** drag its line. The value updates as you drag, and the change is
  sent as soon as you release, for positions and pending orders alike. A level on the wrong side of
  the price is explained, not sent, and the line returns to where it was.
- **Move a pending order:** drag its entry line, then choose **Apply** to send the new price or
  **Cancel** to discard it.
- **Add a missing stop or target:** a position without a stop loss or take profit shows **SL** or
  **TP** tabs on its entry line. Drag a tab up or down and release to set the level.
- **Close or cancel from the chart:** click the **×** on a position's entry line to close it, or on a
  pending order's line to cancel it. OpenTerm asks for confirmation unless one-click trading is on.
- **Focus one trade:** with several trades on a chart, point at a trade's label on the chart, or at
  its row in **Toolbox → Trade**, to see which stop and target belong to it. Its entry, stop loss and
  take profit stay bright with its ticket number, a red band runs from the entry to the stop and a
  green band to the target, and every other line fades. Click the label or the row to keep the
  focus; click it again, click elsewhere or press Escape to clear it. Dragging a line focuses its
  trade too.

### One-click trading

**Tools → One Click Trading** shows buy and sell buttons on every chart and sends orders without a
confirmation dialog. Turn it on only when you understand that a single click places a trade.

### Depth of Market

**View → Depth Of Market** (Alt+B) shows the order book when your broker publishes market depth.
Otherwise it shows a price ladder without volumes. Clicking a price opens an order ticket at that
price; it never sends an order directly.

## Price alerts

**Tools → Price Alerts…** sets alerts on the bid or ask price, and **Add Alert** in the chart's context
menu sets one at the price under the pointer. Active alerts show as dashed lines on the symbol's charts.
Drag a line, or its **Alert** label, to move the alert to another price; the cross on the label removes
it. An alert moved past the current price waits for the price to come from the other side.

To be told when price reaches a **zone**, select a rectangle on the chart and press the bell on its
toolbar, or right-click it. Horizontal lines and rays have the bell too. The alert fires when the bid
reaches the nearer edge, from above or below. If price is already inside, it waits for price to leave
and come back. It follows the drawing when you move or resize it, keeps working past the rectangle's
right side, and goes when you delete the drawing (undo brings both back). Text on the rectangle, such as
"1H POI", is used as the alert's name.

An alert fires once, while OpenTerm is running. A broker's symbol, or a synthetic one, needs the account
it was set on to be connected. OpenTerm Feed and Hyperliquid symbols need no account.

**Settings → Alerts** chooses how this computer tells you:

- **Desktop notification:** shown by the system, also when OpenTerm is minimised. It stays until you
  dismiss it, and clicking it brings OpenTerm forward.
- **Sound:** a short chime.
- **Email:** sent by Tradescribe to the address of your Tradescribe account. The switch shows only when
  [Journaling](connections.md) is connected and Tradescribe supports it.

- **Telegram and other channels** (desktop app): messages to Telegram, Discord, Slack or any HTTPS
  address. For Telegram, make a bot with @BotFather, send it a message, then enter the bot's token and
  your chat id and press **Save channels**. A channel gets the events you turn on for it; channels made
  for [signals](signal-api.md#notifications) are the same ones, so turn on **Price alerts** there if you
  already have one.

**Send a test alert** tries everything that is on. If no notification appears, check that the system
allows notifications for OpenTerm and that Do Not Disturb is off.

**In a browser,** alerts arrive as push notifications, also with the page closed. Turn on **Push
notifications** in **Settings → Alerts**, or in **Menu → Notifications** on the phone layout, or say yes
when the browser asks at your first alert. The full site and the phone layout are turned on separately.

- On an iPhone or iPad, first add OpenTerm to the Home Screen from the Share menu, and open it there.
- On the full site, alerts on Hyperliquid and synthetic symbols, and on a zone price is already inside,
  are checked only while the page is open.
- If the switch says notifications are blocked, allow them in the browser's settings for the site.

## History

**Toolbox → History** lists deals for the selected period, with total profit and deposits. Right-click
it to change the period, or choose **Export CSV** to save deals and orders with UTC timestamps.
