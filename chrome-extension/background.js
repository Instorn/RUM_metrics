// Optimized Background Script (Service Worker) для RUM Data Collector
// Обрабатывает только агрегированные метрики

let aggregatedData = {
  webVitals: [],
  aggregatedMetrics: [],
  isCollecting: true
};

// Инициализация при запуске расширения
chrome.runtime.onInstalled.addListener(function() {
  console.log('Optimized RUM Data Collector установлен');
  
  // Устанавливаем настройки по умолчанию
  chrome.storage.sync.set({
    'rumEnabled': true,
    'serverUrl': ''
  });
});

// Получение сообщений от content scripts
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.type === 'RUM_DATA') {
    handleRumData(request.data, sender);
    sendResponse({success: true});
  }
  
  if (request.type === 'GET_AGGREGATED_DATA') {
    sendResponse({data: aggregatedData});
  }
  
  if (request.type === 'CLEAR_RUM_DATA') {
    clearAggregatedData();
    sendResponse({success: true});
  }
  
  if (request.type === 'EXPORT_RUM_DATA') {
    exportAggregatedData();
    sendResponse({success: true});
  }
  
  return true;
});

// Обработка полученных RUM данных
function handleRumData(data, sender) {
  if (!aggregatedData.isCollecting) return;
  
  const rumEntry = {
    timestamp: Date.now(),
    url: sender.tab?.url || 'unknown',
    tabId: sender.tab?.id || 0,
    ...data
  };
  
  // Сохраняем разные типы данных в соответствующие массивы
  if (data.type === 'web-vitals') {
    aggregatedData.webVitals.push(rumEntry);
    // Ограничиваем размер (последние 100 записей)
    if (aggregatedData.webVitals.length > 100) {
      aggregatedData.webVitals = aggregatedData.webVitals.slice(-50);
    }
  } else if (data.type === 'aggregated-metrics') {
    aggregatedData.aggregatedMetrics.push(rumEntry);
    // Ограничиваем размер (последние 100 записей)
    if (aggregatedData.aggregatedMetrics.length > 100) {
      aggregatedData.aggregatedMetrics = aggregatedData.aggregatedMetrics.slice(-50);
    }
  }
  
  // Сохраняем в локальное хранилище
  chrome.storage.local.set({'aggregatedRumData': aggregatedData});
  
  // Отправляем данные на сервер
  sendToServer(rumEntry);
}

// Отправка данных на сервер
async function sendToServer(data) {
  try {
    const settings = await chrome.storage.sync.get('serverUrl');
    if (!settings.serverUrl) return;
    
    fetch(settings.serverUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data)
    }).catch(error => {
      console.log('Ошибка отправки RUM данных на сервер:', error);
    });
  } catch (error) {
    console.log('Ошибка получения настроек сервера:', error);
  }
}

// Экспорт агрегированных данных
function exportAggregatedData() {
  if (aggregatedData.webVitals.length === 0 && aggregatedData.aggregatedMetrics.length === 0) {
    return;
  }
  
  // Создаём сводный отчёт
  const report = generateAggregatedReport();
  
  const dataStr = JSON.stringify(report, null, 2);
  const blob = new Blob([dataStr], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  
  chrome.downloads.download({
    url: url,
    filename: `rum-aggregated-report-${new Date().toISOString().split('T')[0]}.json`
  });
}

// Генерация агрегированного отчёта
function generateAggregatedReport() {
  const report = {
    generatedAt: new Date().toISOString(),
    period: {
      from: getOldestTimestamp(),
      to: Date.now()
    },
    webVitals: analyzeWebVitals(),
    performance: analyzePerformanceMetrics(),
    pcIdentifiers: extractPCIdentifiers(),
    summary: generateSummary()
  };
  
  return report;
}

// Анализ Web Vitals
function analyzeWebVitals() {
  if (aggregatedData.webVitals.length === 0) return null;
  
  const lcpValues = aggregatedData.webVitals.map(entry => entry.lcp).filter(v => v > 0);
  const inpValues = aggregatedData.webVitals.map(entry => entry.inp).filter(v => v > 0);
  const clsValues = aggregatedData.webVitals.map(entry => entry.cls).filter(v => v >= 0);
  const ttfbValues = aggregatedData.webVitals.map(entry => entry.ttfb).filter(v => v > 0);
  
  return {
    lcp: calculateStats(lcpValues),
    inp: calculateStats(inpValues),
    cls: calculateStats(clsValues),
    ttfb: calculateStats(ttfbValues),
    sampleSize: aggregatedData.webVitals.length
  };
}

// Анализ метрик производительности
function analyzePerformanceMetrics() {
  if (aggregatedData.aggregatedMetrics.length === 0) return null;
  
  const longTaskRatios = aggregatedData.aggregatedMetrics.map(entry => entry.longTasks?.ratio || 0);
  const errorRates = aggregatedData.aggregatedMetrics.map(entry => entry.errors?.rate || 0);
  const clickToCardTimes = aggregatedData.aggregatedMetrics
    .filter(entry => entry.customTimings?.clickToCard)
    .map(entry => entry.customTimings.clickToCard.median);
  
  return {
    longTaskRatio: calculateStats(longTaskRatios),
    errorRate: calculateStats(errorRates),
    clickToCardTime: clickToCardTimes.length > 0 ? calculateStats(clickToCardTimes) : null,
    sampleSize: aggregatedData.aggregatedMetrics.length
  };
}

// Извлечение уникальных идентификаторов ПК
function extractPCIdentifiers() {
  const allEntries = [...aggregatedData.webVitals, ...aggregatedData.aggregatedMetrics];
  const pcIdentifiers = {};
  
  allEntries.forEach(entry => {
    if (entry.pcIdentifier && entry.pcIdentifier.fullId) {
      const pcId = entry.pcIdentifier.fullId;
      if (!pcIdentifiers[pcId]) {
        pcIdentifiers[pcId] = {
          id: pcId,
          systemInfo: entry.pcIdentifier.systemInfo || {},
          firstSeen: entry.timestamp,
          lastSeen: entry.timestamp,
          sessionsCount: 1,
          webVitalsCount: 0,
          aggregatedMetricsCount: 0
        };
      } else {
        pcIdentifiers[pcId].lastSeen = Math.max(pcIdentifiers[pcId].lastSeen, entry.timestamp);
        pcIdentifiers[pcId].sessionsCount++;
      }
      
      // Подсчитываем типы записей для каждого ПК
      if (entry.type === 'web-vitals') {
        pcIdentifiers[pcId].webVitalsCount++;
      } else if (entry.type === 'aggregated-metrics') {
        pcIdentifiers[pcId].aggregatedMetricsCount++;
      }
    }
  });
  
  return Object.values(pcIdentifiers);
}

// Расчёт статистик (медиана, 95 перцентиль, среднее)
function calculateStats(values) {
  if (values.length === 0) return null;
  
  const sorted = values.sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  
  return {
    count: values.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    median: getPercentile(sorted, 50),
    p75: getPercentile(sorted, 75),
    p95: getPercentile(sorted, 95),
    avg: Math.round((sum / values.length) * 100) / 100
  };
}

// Вычисление перцентилей
function getPercentile(sortedArray, percentile) {
  const index = Math.ceil((percentile / 100) * sortedArray.length) - 1;
  return sortedArray[Math.max(0, index)] || 0;
}

// Генерация сводки
function generateSummary() {
  const totalSessions = new Set([
    ...aggregatedData.webVitals.map(entry => `${entry.tabId}-${entry.url}`),
    ...aggregatedData.aggregatedMetrics.map(entry => `${entry.tabId}-${entry.url}`)
  ]).size;
  
  return {
    totalSessions: totalSessions,
    webVitalsRecords: aggregatedData.webVitals.length,
    aggregatedMetricsRecords: aggregatedData.aggregatedMetrics.length,
    dataCollectionPeriod: getDataCollectionPeriod()
  };
}

// Получение самой старой временной метки
function getOldestTimestamp() {
  const allTimestamps = [
    ...aggregatedData.webVitals.map(entry => entry.timestamp),
    ...aggregatedData.aggregatedMetrics.map(entry => entry.timestamp)
  ];
  
  return allTimestamps.length > 0 ? Math.min(...allTimestamps) : Date.now();
}

// Получение периода сбора данных
function getDataCollectionPeriod() {
  const oldest = getOldestTimestamp();
  const newest = Date.now();
  const periodHours = Math.round((newest - oldest) / (1000 * 60 * 60) * 10) / 10;
  
  return `${periodHours} hours`;
}

// Очистка агрегированных данных
function clearAggregatedData() {
  aggregatedData = {
    webVitals: [],
    aggregatedMetrics: [],
    isCollecting: true
  };
  chrome.storage.local.set({'aggregatedRumData': aggregatedData});
}

// Восстановление данных из хранилища при запуске
chrome.storage.local.get('aggregatedRumData', (result) => {
  if (result.aggregatedRumData) {
    aggregatedData = result.aggregatedRumData;
    aggregatedData.isCollecting = true; // Всегда включаем сбор при запуске
  }
});

// Периодическая очистка старых данных (старше 7 дней)
setInterval(() => {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  
  aggregatedData.webVitals = aggregatedData.webVitals.filter(entry => entry.timestamp > weekAgo);
  aggregatedData.aggregatedMetrics = aggregatedData.aggregatedMetrics.filter(entry => entry.timestamp > weekAgo);
  
  chrome.storage.local.set({'aggregatedRumData': aggregatedData});
}, 60 * 60 * 1000); // каждый час

console.log('Optimized RUM Data Collector service worker запущен');
