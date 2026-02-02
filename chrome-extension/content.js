// Optimized Content Script для RUM Data Collector
// Собирает только агрегированные метрики: LCP/INP/CLS/TTFB + Long Tasks + Error Rate

let rumSettings = {
  rumEnabled: true,
  serverUrl: ''
};

// Переменные для агрегации
let longTaskCount = 0;
let totalLongTaskTime = 0;
let errorCount = 0;
let pageLoadStart = Date.now();
let customTimings = [];

// Системная информация для идентификации ПК
let pcIdentifier = null;

// Загружаем настройки
chrome.storage.sync.get(['rumEnabled', 'serverUrl'], (result) => {
  rumSettings = {...rumSettings, ...result};
  
  // Проверяем managed storage (корпоративные политики)
  checkManagedStorage().then(managedSettings => {
    // Объединяем настройки: managed > sync > defaults
    rumSettings = {...rumSettings, ...result, ...managedSettings};
    
    console.log('RUM Settings loaded:', rumSettings);
    console.log('Managed settings found:', managedSettings);
    
    if (rumSettings.rumEnabled) {
      initRumCollection();
    }
  }).catch((error) => {
    console.log('Managed storage error:', error);
    // Managed storage недоступен, используем обычные настройки
    if (rumSettings.rumEnabled) {
      initRumCollection();
    }
  });
});

// Проверка корпоративных настроек через managed storage
async function checkManagedStorage() {
  try {
    // Пытаемся получить настройки из managed storage (Enterprise Policy)
    const managedSettings = await new Promise((resolve, reject) => {
      if (chrome.storage && chrome.storage.managed) {
        chrome.storage.managed.get([
          'customPCName',
          'serverUrl', 
          'rumEnabled',
          'collectPerformance',
          'collectErrors',
          'collectUserInteractions',
          'organizationName',
          'department',
          'location'
        ], (result) => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
          } else {
            resolve(result);
          }
        });
      } else {
        reject(new Error('Managed storage not available'));
      }
    });
    
    console.log('Managed storage settings found:', managedSettings);
    
    // Преобразуем настройки в формат rumSettings
    const processedSettings = {};
    
    if (managedSettings.customPCName) {
      processedSettings.customPCName = managedSettings.customPCName;
    }
    
    if (managedSettings.serverUrl) {
      processedSettings.serverUrl = managedSettings.serverUrl;
    }
    
    if (typeof managedSettings.rumEnabled === 'boolean') {
      processedSettings.rumEnabled = managedSettings.rumEnabled;
    }
    
    if (typeof managedSettings.collectPerformance === 'boolean') {
      processedSettings.collectPerformance = managedSettings.collectPerformance;
    }
    
    if (typeof managedSettings.collectErrors === 'boolean') {
      processedSettings.collectErrors = managedSettings.collectErrors;
    }
    
    if (typeof managedSettings.collectUserInteractions === 'boolean') {
      processedSettings.collectUserInteractions = managedSettings.collectUserInteractions;
    }
    
    // Дополнительные корпоративные поля
    if (managedSettings.organizationName) {
      processedSettings.organizationName = managedSettings.organizationName;
    }
    
    if (managedSettings.department) {
      processedSettings.department = managedSettings.department;
    }
    
    if (managedSettings.location) {
      processedSettings.location = managedSettings.location;
    }
    
    return processedSettings;
    
  } catch (error) {
    console.log('Managed storage not available or error:', error.message);
    throw error;
  }
}

// Инициализация сбора RUM данных
function initRumCollection() {
  generatePCIdentifier();
  collectCoreWebVitals();
  collectLongTasks();
  collectJavaScriptErrors();
  collectCustomTimings();
  
  // Отправляем агрегированные данные каждые 30 секунд
  setInterval(sendAggregatedData, 30000);
}

// Генерация уникального идентификатора ПК на основе системных характеристик
function generatePCIdentifier() {
  try {
    const systemInfo = {
      platform: navigator.platform || 'unknown',
      userAgent: navigator.userAgent || '',
      language: navigator.language || 'unknown',
      languages: navigator.languages?.join(',') || '',
      hardwareConcurrency: navigator.hardwareConcurrency || 0,
      deviceMemory: navigator.deviceMemory || 0,
      screenResolution: `${screen.width}x${screen.height}`,
      colorDepth: screen.colorDepth || 0,
      pixelDepth: screen.pixelDepth || 0,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown',
      cookieEnabled: navigator.cookieEnabled || false,
      onLine: navigator.onLine || false
    };
    
    // Попытка получить имя ПК через WebRTC (только если нет managed storage)
    if (!rumSettings.customPCName) {
      tryGetPCNameViaWebRTC().then(detectedPCName => {
        updatePCIdentifierWithName(detectedPCName);
      }).catch(() => {
        console.log('WebRTC hostname detection failed, using generated ID');
      });
    } else {
      console.log('Using managed storage PC name, skipping WebRTC detection');
    }
    
    // Извлекаем полезную информацию из User Agent
    const ua = navigator.userAgent;
    let osInfo = 'Unknown OS';
    let browserInfo = 'Unknown Browser';
    
    // Определяем ОС
    if (ua.includes('Windows NT 10.0')) osInfo = 'Windows 10/11';
    else if (ua.includes('Windows NT 6.3')) osInfo = 'Windows 8.1';
    else if (ua.includes('Windows NT 6.1')) osInfo = 'Windows 7';
    else if (ua.includes('Mac OS X')) {
      const macVersion = ua.match(/Mac OS X (\d+[._]\d+)/);
      osInfo = macVersion ? `macOS ${macVersion[1].replace('_', '.')}` : 'macOS';
    }
    else if (ua.includes('Linux')) osInfo = 'Linux';
    
    // Определяем браузер
    if (ua.includes('Chrome/') && !ua.includes('Edg/')) {
      const chromeVersion = ua.match(/Chrome\/(\d+)/);
      browserInfo = chromeVersion ? `Chrome ${chromeVersion[1]}` : 'Chrome';
    }
    else if (ua.includes('Edg/')) {
      const edgeVersion = ua.match(/Edg\/(\d+)/);
      browserInfo = edgeVersion ? `Edge ${edgeVersion[1]}` : 'Edge';
    }
    else if (ua.includes('Firefox/')) {
      const firefoxVersion = ua.match(/Firefox\/(\d+)/);
      browserInfo = firefoxVersion ? `Firefox ${firefoxVersion[1]}` : 'Firefox';
    }
    
    // Создаём читаемый идентификатор
    const readableId = `${osInfo}_${browserInfo}_${systemInfo.screenResolution}`;
    
    // Создаём хэш для уникальности (простая хэш-функция)
    const systemString = JSON.stringify(systemInfo);
    let hash = 0;
    for (let i = 0; i < systemString.length; i++) {
      const char = systemString.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Конвертируем в 32bit integer
    }
    const hashStr = Math.abs(hash).toString(16).substring(0, 8).toUpperCase();
    
    pcIdentifier = {
      readableId: readableId,
      uniqueHash: hashStr,
      fullId: `${readableId}-${hashStr}`,
      pcName: null, // Будет обновлено если найдется имя ПК
      systemInfo: {
        os: osInfo,
        browser: browserInfo,
        screen: systemInfo.screenResolution,
        cores: systemInfo.hardwareConcurrency,
        memory: systemInfo.deviceMemory ? `${systemInfo.deviceMemory}GB` : 'Unknown',
        timezone: systemInfo.timezone,
        language: systemInfo.language
      },
      generatedAt: new Date().toISOString()
    };
    
    // Проверяем есть ли настройка имени ПК из managed storage (корпоративные политики)
    if (rumSettings.customPCName) {
      pcIdentifier.pcName = rumSettings.customPCName;
      pcIdentifier.fullId = `${rumSettings.customPCName}_${readableId}-${hashStr}`;
      console.log('Using managed storage PC name:', rumSettings.customPCName);
      
      // Добавляем корпоративную информацию если есть
      if (rumSettings.organizationName) {
        pcIdentifier.systemInfo.organization = rumSettings.organizationName;
      }
      if (rumSettings.department) {
        pcIdentifier.systemInfo.department = rumSettings.department;
      }
      if (rumSettings.location) {
        pcIdentifier.systemInfo.location = rumSettings.location;
      }
      
      // Сохраняем в storage для использования в popup
      chrome.storage.local.set({ 'pcIdentifier': pcIdentifier });
      return; // Используем managed storage настройки
    }
    
    // Если managed storage не содержит customPCName, проверяем user settings
    chrome.storage.sync.get('customPCName', (result) => {
      if (result.customPCName) {
        pcIdentifier.pcName = result.customPCName;
        pcIdentifier.fullId = `${result.customPCName}_${readableId}-${hashStr}`;
        console.log('Using custom PC name:', result.customPCName);
      }
      
      // Сохраняем в storage для использования в popup
      chrome.storage.local.set({ 'pcIdentifier': pcIdentifier });
    });
    
    console.log('PC Identifier generated:', pcIdentifier.fullId);
    
  } catch (error) {
    console.log('Ошибка генерации идентификатора ПК:', error);
    pcIdentifier = {
      readableId: 'Unknown-PC',
      uniqueHash: 'UNKNOWN',
      fullId: 'Unknown-PC-UNKNOWN',
      pcName: null,
      systemInfo: {},
      generatedAt: new Date().toISOString()
    };
  }
}

// Попытка получить имя ПК через WebRTC
function tryGetPCNameViaWebRTC() {
  return new Promise((resolve, reject) => {
    if (!window.RTCPeerConnection) {
      reject('WebRTC not supported');
      return;
    }
    
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    
    pc.createDataChannel('');
    pc.createOffer().then(pc.setLocalDescription.bind(pc));
    
    const timeout = setTimeout(() => {
      pc.close();
      reject('Timeout');
    }, 3000);
    
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const candidate = event.candidate.candidate;
        
        // Ищем локальные IP адреса в candidate строке
        const match = candidate.match(/(\d+\.\d+\.\d+\.\d+)/);
        if (match) {
          const localIP = match[1];
          
          // Пытаемся сделать reverse DNS lookup (не всегда работает в браузере)
          // Но можем попробовать получить hostname из WebRTC
          const hostnameMatch = candidate.match(/raddr\s+([^\s]+)/);
          if (hostnameMatch && hostnameMatch[1] !== localIP) {
            clearTimeout(timeout);
            pc.close();
            resolve(hostnameMatch[1]);
            return;
          }
        }
      }
    };
  });
}

// Обновление идентификатора с найденным именем ПК
function updatePCIdentifierWithName(detectedName) {
  // НЕ перезаписываем имя ПК если оно уже установлено из managed storage
  if (rumSettings.customPCName) {
    console.log('PC name already set from managed storage, ignoring WebRTC detection:', detectedName);
    return;
  }
  
  if (pcIdentifier && detectedName && detectedName !== 'localhost' && detectedName !== '0.0.0.0') {
    pcIdentifier.pcName = detectedName;
    pcIdentifier.fullId = `${detectedName}_${pcIdentifier.readableId}-${pcIdentifier.uniqueHash}`;
    
    console.log('Updated PC identifier with detected name:', detectedName);
    chrome.storage.local.set({ 'pcIdentifier': pcIdentifier });
  }
}

// Сбор основных Web Vitals + TTFB
function collectCoreWebVitals() {
  let lcp = 0;
  let cls = 0;
  let inp = 0;
  let ttfb = 0;

  // TTFB (Time to First Byte)
  if (performance.timing) {
    ttfb = performance.timing.responseStart - performance.timing.requestStart;
  } else {
    // Для Navigation Timing API Level 2
    const navigation = performance.getEntriesByType('navigation')[0];
    if (navigation) {
      ttfb = navigation.responseStart - navigation.requestStart;
    }
  }

  // Largest Contentful Paint (LCP)
  try {
  const lcpObserver = new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    const lastEntry = entries[entries.length - 1];
    lcp = lastEntry.startTime;
  });
    lcpObserver.observe({entryTypes: ['largest-contentful-paint']});
  } catch (e) {
    // LCP не поддерживается
  }

  // Interaction to Next Paint (INP) - заменяет FID
  try {
    const inpObserver = new PerformanceObserver((entryList) => {
      const entries = entryList.getEntries();
      entries.forEach((entry) => {
        // INP измеряет полное время от взаимодействия до отрисовки
        const interactionTime = entry.processingEnd - entry.startTime;
        inp = Math.max(inp, interactionTime);
      });
    });
    // Наблюдаем за event timing для INP
    inpObserver.observe({entryTypes: ['event']});
  } catch (e) {
    // Fallback на first-input если event timing не поддерживается
    try {
  const fidObserver = new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    entries.forEach((entry) => {
          inp = entry.processingStart - entry.startTime;
    });
  });
    fidObserver.observe({entryTypes: ['first-input']});
  } catch (e) {
      // INP/FID не поддерживается
    }
  }
  
  // Cumulative Layout Shift (CLS)
  try {
  const clsObserver = new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    entries.forEach((entry) => {
      if (!entry.hadRecentInput) {
        cls += entry.value;
      }
    });
  });
    clsObserver.observe({entryTypes: ['layout-shift']});
  } catch (e) {
    // CLS не поддерживается
  }
  
  // Отправляем Web Vitals через 10 секунд после загрузки
  setTimeout(() => {
    sendRumData({
      type: 'web-vitals',
      url: window.location.href,
      lcp: Math.round(lcp),
      inp: Math.round(inp),
      cls: Math.round(cls * 1000) / 1000, // Округляем до 3 знаков
      ttfb: Math.round(ttfb),
      pcIdentifier: pcIdentifier
    });
  }, 10000);
}

// Сбор Long Tasks и расчёт доли
function collectLongTasks() {
  try {
    const longTaskObserver = new PerformanceObserver((entryList) => {
      const entries = entryList.getEntries();
      entries.forEach((entry) => {
        longTaskCount++;
        totalLongTaskTime += entry.duration;
      });
    });
    longTaskObserver.observe({entryTypes: ['longtask']});
  } catch (e) {
    // Long Tasks не поддерживаются
  }
}

// Упрощённый сбор JavaScript ошибок для расчёта Error Rate
function collectJavaScriptErrors() {
  window.addEventListener('error', () => {
    errorCount++;
  });
  
  window.addEventListener('unhandledrejection', () => {
    errorCount++;
  });
}

// Кастомная метрика: время "от клика до карточки"
function collectCustomTimings() {
  let clickStartTime = null;
  
  // Отслеживаем клики по элементам, которые могут загружать карточки
  document.addEventListener('click', (event) => {
    const element = event.target;
    
    // Определяем элементы, которые могут вызывать загрузку карточек
    if (element.matches('button, a, [data-card], [data-load], .card-trigger, .load-trigger') ||
        element.closest('button, a, [data-card], [data-load], .card-trigger, .load-trigger')) {
      
      clickStartTime = performance.now();
      
      // Наблюдаем за новыми элементами (карточками)
      observeNewCards(clickStartTime);
    }
  });
}

// Наблюдение за появлением новых карточек
function observeNewCards(startTime) {
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // Ищем элементы, похожие на карточки
            if (node.matches('.card, .item, .product, [data-card-id], .list-item, .result') ||
                node.querySelector('.card, .item, .product, [data-card-id], .list-item, .result')) {
              
              const endTime = performance.now();
              const clickToCardTime = endTime - startTime;
              
              customTimings.push({
                type: 'click-to-card',
                duration: Math.round(clickToCardTime),
                timestamp: Date.now()
              });
              
              observer.disconnect();
            }
          }
        });
      }
    });
  });
  
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
  
  // Отключаем наблюдение через 5 секунд
  setTimeout(() => observer.disconnect(), 5000);
}

// Отправка агрегированных данных
function sendAggregatedData() {
  const now = Date.now();
  const sessionDuration = now - pageLoadStart;
  
  // Рассчитываем агрегированные метрики
  const longTaskRatio = sessionDuration > 0 ? (totalLongTaskTime / sessionDuration) : 0;
  const errorRate = sessionDuration > 0 ? (errorCount / (sessionDuration / 1000)) : 0; // ошибок в секунду
  
  // Статистика по кастомным таймингам
  let clickToCardStats = null;
  if (customTimings.length > 0) {
    const durations = customTimings.map(t => t.duration).sort((a, b) => a - b);
    clickToCardStats = {
      count: durations.length,
      median: getPercentile(durations, 50),
      p95: getPercentile(durations, 95),
      avg: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    };
  }
  
  const aggregatedData = {
    type: 'aggregated-metrics',
    timestamp: now,
    url: window.location.href,
    sessionDuration: Math.round(sessionDuration),
    longTasks: {
      count: longTaskCount,
      totalTime: Math.round(totalLongTaskTime),
      ratio: Math.round(longTaskRatio * 1000) / 1000
    },
    errors: {
      count: errorCount,
      rate: Math.round(errorRate * 1000) / 1000
    },
    customTimings: {
      clickToCard: clickToCardStats
    },
    pcIdentifier: pcIdentifier
  };
  
  sendRumData(aggregatedData);
  
  // Сброс счётчиков для следующего периода
  resetCounters();
}

// Сброс счётчиков
function resetCounters() {
  longTaskCount = 0;
  totalLongTaskTime = 0;
  errorCount = 0;
  customTimings = [];
  pageLoadStart = Date.now();
}

// Вычисление перцентилей
function getPercentile(sortedArray, percentile) {
  const index = Math.ceil((percentile / 100) * sortedArray.length) - 1;
  return sortedArray[index] || 0;
}

// Функция отправки RUM данных в background script
function sendRumData(data) {
  if (!rumSettings.rumEnabled) return;
  
  chrome.runtime.sendMessage({
    type: 'RUM_DATA',
    data: data
  });
}

console.log('Optimized RUM Data Collector loaded for:', window.location.href);