# Tides

「深藍的脈動」：學測地球科學第 4 章（海洋）總複習網站。19 節觀念、214 題練習、15 個模擬器，每個選項都有詳解，附一台邊看題目邊算的科學計算機。

首頁是一頁往下滑的介紹：月球拉動海面、往下潛看水溫、聖嬰和反聖嬰的三種年份、從太空看海流，滑一下一頁，每一頁的動畫自己慢慢播，播完可以左右拖、點按鈕自己玩。內容以課本為標準，老師強調的重點和講義裡的題目都收進來了。全站沒有外部服務，開過一次之後，離線也能用。

第 2 章「從地球看宇宙」在另一個儲存庫：[solunar.github.io](https://github.com/lucashsu0718/solunar.github.io)。

## 打開網站

第一次要在 GitHub 打開網頁功能，用瀏覽器操作一次就好：

1. **Settings → Pages**，Branch 選 `main`、資料夾選 `/ (root)`，按 **Save**。
2. 等幾分鐘，打開 <https://lucashsu0718.github.io/tides/>。

用手機的瀏覽器打開後，選「加到主畫面」，就會像 App 一樣有自己的圖示。

## 改內容

文字和題目都在 `src/content/`。改完執行下面這行，再把變動推上 GitHub：

```
python3 src/build.py
```

只需要 Python 3。`index.html`、`sw.js`、`assets/tides.css`、`assets/tides.js`、`assets/sims.js` 是產生出來的，不要直接改。標題出現新的字時，程式會重做標題字型，需要 `pip install fonttools brotli`；沒裝也能用，新字會先用系統字型顯示。

一節的第一行：

```
#S 12|表層洋流：~風推出來的~大環流|4-2c|114
```

依序是節次、標題（`~` 是可以換行的地方）、單元、近三年學測考過的年度（可省略）。

題目的寫法：

```
#Q 新編|single|C|core
題幹
A. 選項 :: 這個選項為什麼對或錯
B. 選項 :: 說明
C. 選項 :: 說明
D. 選項 :: 說明
= 補充說明（可省略）
```

- 第一行依序是出處、題型（`single` 單選、`multi` 多選、`open` 問答）、答案、`core`（核心題，可省略）。要附圖就再加 `|fig:圖名`。
- 少寫一個選項說明、答案和「應選幾項」對不起來，程式會停下來告訴你是哪一題。
- 出處裡有「老師講義」的題目，和 `[box teacher|標題]` 框起來的重點，會自動收進附錄的「老師強調總整理」。
- 作答紀錄認的是題目內容，新增或刪除題目，不會弄亂已經做過的紀錄。

換年度時，改 `src/ui/95-cover.js` 開頭的 `EXAM`（學測第一天），首頁「今天的海」就會跟著換。

## 改外觀

首頁的每一段、配色、字型都在 `src/ui/`，一段一組檔案。規則寫在 [`src/ui/README.md`](src/ui/README.md)，改之前先看。

## 檔案

| 位置 | 內容 |
|---|---|
| `src/content/` | 各節觀念、題目、附錄 |
| `src/figs/` | 觀念圖和題目附圖，都是用公式算出來再畫 |
| `src/sims/` | 模擬器 |
| `src/ui/` | 首頁的每一段、內頁樣式、共用的動畫程式 |
| `src/config.py` | 網站名稱、網址、單元 |
| `src/build.py`、`src/layout.py` | 組成 `index.html`，挑出標題字型要用的字 |
| `src/prerender.js` | 改了圖、模擬器、圖示或首頁開場才要跑，需要 Node 和 Playwright |
| `src/sw.js` | 離線功能的範本 |
| `assets/app.js` | 換節、作答、錯題本、搜尋 |
| `tests/check.js` | 整站檢查 |

## 檢查

```
node tests/check.js
```

一分多鐘，會真的打開瀏覽器：每一題都作答一次、每個模擬器都動一次、每個連結都走一次，首頁用觸控、滾輪一頁一頁翻，計算機算六十幾個算式，也檢查四種螢幕寬度、日間和夜間的對比、離線、列印，以及關掉 JavaScript、從電腦直接打開檔案的樣子。第一次用要先裝：`npm i -g playwright && npx playwright install chromium`。

## 來源與授權

- 標示「學測」的題目出自大考中心歷屆試題，附圖依原題重畫；標示「老師講義」的是上課講義裡的題目；標示「課本改編」「學測改編」「新編」的文字與其他圖表為自製。
- 地球影像是 NASA 的 Blue Marble。
- 月面影像由 Ruslan Kabatsayev 用 NASA LROC 資料製作，取自 [Stellarium](https://github.com/Stellarium/stellarium/blob/master/CREDITS.md)，本站投影、裁切、打上日光，同樣以 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant) 授權。
- 標題字型是 [Inter](https://github.com/rsms/inter) 和 [Noto Sans TC](https://github.com/notofonts/noto-cjk) 的子集，授權都是 SIL Open Font License。
- 授權全文在 `assets/licenses.txt`，各項資料的出處在網站附錄的「資料來源」。
