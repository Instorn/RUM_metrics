// Упрощённый JavaScript для popup интерфейса RUM Data Collector

let aggregatedData = null;

// Инициализация popup
document.addEventListener('DOMContentLoaded', function() {
  loadSettings();
  loadAggregatedData();
  loadPCIdentifier();
  bindEvents();
  
  // Обновляем данные каждые 10 секунд
  setInterval(() => {
    loadAggregatedData();
    loadPCIdentifier();
  }, 10000);
});

// Загрузка настроек
function loadSettings() {
  chrome.storage.sync.get(['rumEnabled', 'serverUrl'], function(result) {
    // Загружаем пользовательские настройки
    document.getElementById('rum-enabled').checked = result.rumEnabled !== false;
    document.getElementById('server-url').value = result.serverUrl || '';
    
    // Затем проверяем managed storage (корпоративные политики)
    if (chrome.storage && chrome.storage.managed) {
      chrome.storage.managed.get([
        'customPCName', 'serverUrl', 'rumEnabled', 'organizationName', 'department', 'location'
      ], function(managedResult) {
        if (!chrome.runtime.lastError && Object.keys(managedResult).length > 0) {
          console.log('Managed settings found:', managedResult);
          
          // Управляется системными настройками - делаем поля read-only
          if (managedResult.serverUrl) {
            document.getElementById('server-url').value = managedResult.serverUrl;
            document.getElementById('server-url').disabled = true;
            document.getElementById('server-url').title = 'Настроено автоматически';
          }
          
          if (typeof managedResult.rumEnabled === 'boolean') {
            document.getElementById('rum-enabled').checked = managedResult.rumEnabled;
            document.getElementById('rum-enabled').disabled = true;
            document.getElementById('rum-enabled').parentElement.title = 'Настроено автоматически';
          }
          
          // Показываем индикатор managed storage
          showManagedStorageIndicator(managedResult);
        }
        
        updateStatus(document.getElementById('rum-enabled').checked);
      });
    } else {
      updateStatus(result.rumEnabled !== false);
    }
  });
}

// Сохранение настроек
function saveSettings() {
  const settings = {
    rumEnabled: document.getElementById('rum-enabled').checked,
    serverUrl: document.getElementById('server-url').value
  };
  
  chrome.storage.sync.set(settings, function() {
    updateStatus(settings.rumEnabled);
    showNotification('Настройки сохранены!');
  });
}

// Показ индикатора managed storage
function showManagedStorageIndicator(managedSettings) {
  const infoSection = document.querySelector('.info-section');
  
  // Удаляем старый индикатор если есть
  const existingIndicator = document.getElementById('managed-indicator');
  if (existingIndicator) {
    existingIndicator.remove();
  }
  
  // Создаем новый индикатор
  const managedIndicator = document.createElement('div');
  managedIndicator.id = 'managed-indicator';
  managedIndicator.className = 'managed-indicator';
  
  let managedInfo = '';
  if (managedSettings.organizationName) {
    managedInfo += `Организация: ${managedSettings.organizationName}`;
  }
  if (managedSettings.department) {
    if (managedInfo) managedInfo += '\n';
    managedInfo += `Отдел: ${managedSettings.department}`;
  }
  if (managedSettings.location) {
    if (managedInfo) managedInfo += '\n';
    managedInfo += `Расположение: ${managedSettings.location}`;
  }
  
  managedIndicator.innerHTML = `
    <div class="managed-details">${managedInfo.replace(/\n/g, '<br>')}</div>
  `;
  
  // Вставляем перед первым элементом info-section
  infoSection.insertBefore(managedIndicator, infoSection.firstChild);
}

// Загрузка идентификатора ПК
function loadPCIdentifier() {
  chrome.storage.local.get('pcIdentifier', function(result) {
    if (result.pcIdentifier) {
      const pcId = result.pcIdentifier.fullId || 'Unknown-PC';
      
      // Обновляем полный идентификатор ПК внизу
      document.getElementById('pc-identifier').textContent = pcId;
      document.getElementById('pc-identifier').title = 
        `OS: ${result.pcIdentifier.systemInfo?.os || 'Unknown'}\n` +
        `Browser: ${result.pcIdentifier.systemInfo?.browser || 'Unknown'}\n` +
        `Screen: ${result.pcIdentifier.systemInfo?.screen || 'Unknown'}\n` +
        `Cores: ${result.pcIdentifier.systemInfo?.cores || 'Unknown'}\n` +
        `Memory: ${result.pcIdentifier.systemInfo?.memory || 'Unknown'}\n` +
        `Timezone: ${result.pcIdentifier.systemInfo?.timezone || 'Unknown'}\n` +
        `Generated: ${result.pcIdentifier.generatedAt || 'Unknown'}`;
      
      // Обновляем отображение текущего имени ПК в настройках
      const currentPCNameElement = document.getElementById('current-pc-name');
      if (currentPCNameElement) {
        const displayName = result.pcIdentifier.pcName || 'Автоопределение';
        const source = result.pcIdentifier.pcName ? 
          (result.pcIdentifier.pcName === result.pcIdentifier.readableId ? 'WebRTC/Авто' : 'Корпоративное') : 
          'Системное';
        
        currentPCNameElement.textContent = displayName;
        currentPCNameElement.title = `Источник: ${source}\nПолный ID: ${pcId}`;
        
        // Добавляем индикатор источника
        currentPCNameElement.className = `pc-name-display ${source.toLowerCase().replace('/', '-')}`;
      }
    } else {
      const currentPCNameElement = document.getElementById('current-pc-name');
      if (currentPCNameElement) {
        currentPCNameElement.textContent = 'Определяется...';
        currentPCNameElement.className = 'pc-name-display detecting';
      }
    }
  });
}

// Загрузка агрегированных данных
function loadAggregatedData() {
  chrome.runtime.sendMessage({type: 'GET_AGGREGATED_DATA'}, function(response) {
    if (response && response.data) {
      aggregatedData = response.data;
      updateMetricsDisplay();
      updateInfoDisplay();
    }
  });
}

// Обновление отображения метрик
function updateMetricsDisplay() {
  if (!aggregatedData) return;
  
  // Анализируем Web Vitals
  const webVitalsStats = analyzeWebVitals();
  document.getElementById('lcp-median').textContent = formatMetric(webVitalsStats.lcp?.median, 'ms');
  document.getElementById('inp-median').textContent = formatMetric(webVitalsStats.inp?.median, 'ms');
  document.getElementById('cls-median').textContent = formatMetric(webVitalsStats.cls?.median, '', 3);
  document.getElementById('ttfb-median').textContent = formatMetric(webVitalsStats.ttfb?.median, 'ms');
  
  // Анализируем агрегированные метрики
  const perfStats = analyzePerformanceMetrics();
  document.getElementById('long-tasks-ratio').textContent = formatMetric(perfStats.longTaskRatio?.median, '%', 1, 100);
  document.getElementById('error-rate').textContent = formatMetric(perfStats.errorRate?.median, '/s', 3);
  document.getElementById('click-to-card').textContent = formatMetric(perfStats.clickToCardTime?.median, 'ms');
}

// Анализ Web Vitals
function analyzeWebVitals() {
  if (!aggregatedData.webVitals || aggregatedData.webVitals.length === 0) {
    return {};
  }
  
  const lcpValues = aggregatedData.webVitals.map(entry => entry.lcp).filter(v => v > 0);
  const inpValues = aggregatedData.webVitals.map(entry => entry.inp).filter(v => v > 0);
  const clsValues = aggregatedData.webVitals.map(entry => entry.cls).filter(v => v >= 0);
  const ttfbValues = aggregatedData.webVitals.map(entry => entry.ttfb).filter(v => v > 0);
  
  return {
    lcp: calculateStats(lcpValues),
    inp: calculateStats(inpValues),
    cls: calculateStats(clsValues),
    ttfb: calculateStats(ttfbValues)
  };
}

// Анализ метрик производительности
function analyzePerformanceMetrics() {
  if (!aggregatedData.aggregatedMetrics || aggregatedData.aggregatedMetrics.length === 0) {
    return {};
  }
  
  const longTaskRatios = aggregatedData.aggregatedMetrics.map(entry => entry.longTasks?.ratio || 0);
  const errorRates = aggregatedData.aggregatedMetrics.map(entry => entry.errors?.rate || 0);
  const clickToCardTimes = aggregatedData.aggregatedMetrics
    .filter(entry => entry.customTimings?.clickToCard)
    .map(entry => entry.customTimings.clickToCard.median);
  
  return {
    longTaskRatio: calculateStats(longTaskRatios),
    errorRate: calculateStats(errorRates),
    clickToCardTime: clickToCardTimes.length > 0 ? calculateStats(clickToCardTimes) : null
  };
}

// Расчёт статистик
function calculateStats(values) {
  if (!values || values.length === 0) return null;
  
  const sorted = values.sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  
  return {
    count: values.length,
    median: getPercentile(sorted, 50),
    p95: getPercentile(sorted, 95),
    avg: sum / values.length
  };
}

// Вычисление перцентилей
function getPercentile(sortedArray, percentile) {
  const index = Math.ceil((percentile / 100) * sortedArray.length) - 1;
  return sortedArray[Math.max(0, index)] || 0;
}

// Форматирование метрик
function formatMetric(value, unit = '', decimals = 0, multiplier = 1) {
  if (value === null || value === undefined || value < 0) return '-';
  
  const formattedValue = Math.round((value * multiplier) * Math.pow(10, decimals)) / Math.pow(10, decimals);
  return `${formattedValue}${unit}`;
}

// Обновление информационного дисплея
function updateInfoDisplay() {
  if (!aggregatedData) return;
  
  document.getElementById('web-vitals-count').textContent = aggregatedData.webVitals?.length || 0;
  document.getElementById('aggregated-count').textContent = aggregatedData.aggregatedMetrics?.length || 0;
  
  // Вычисляем период сбора
  const allTimestamps = [
    ...(aggregatedData.webVitals || []).map(entry => entry.timestamp),
    ...(aggregatedData.aggregatedMetrics || []).map(entry => entry.timestamp)
  ];
  
  const period = allTimestamps.length > 0 ? 
    Math.round((Date.now() - Math.min(...allTimestamps)) / (1000 * 60 * 60) * 10) / 10 : 0;
  
  document.getElementById('collection-period').textContent = period > 0 ? `${period}ч` : '-';
}

// Обновление статуса
function updateStatus(isActive) {
  const indicator = document.getElementById('status-indicator');
  const text = document.getElementById('status-text');
  
  if (isActive) {
    indicator.classList.add('active');
    indicator.classList.remove('inactive');
    text.textContent = 'Активен';
  } else {
    indicator.classList.add('inactive');
    indicator.classList.remove('active');
    text.textContent = 'Неактивен';
  }
}

// Очистка данных
function clearData() {
  if (confirm('Вы уверены, что хотите очистить все собранные данные?')) {
    chrome.runtime.sendMessage({type: 'CLEAR_RUM_DATA'}, function(response) {
      if (response && response.success) {
        aggregatedData = { webVitals: [], aggregatedMetrics: [] };
        updateMetricsDisplay();
        updateInfoDisplay();
        showNotification('Данные очищены');
      }
    });
  }
}

// Экспорт данных
function exportData() {
  chrome.runtime.sendMessage({type: 'EXPORT_RUM_DATA'}, function(response) {
    if (response && response.success) {
      showNotification('Отчёт экспортирован');
    } else {
      showNotification('Ошибка экспорта', 'error');
    }
  });
}

// Показ уведомления
function showNotification(message, type = 'success') {
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.textContent = message;
  document.body.appendChild(notification);
  
  setTimeout(() => {
    notification.classList.add('show');
  }, 10);
  
  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => {
      if (document.body.contains(notification)) {
        document.body.removeChild(notification);
      }
    }, 300);
  }, 2000);
}

// Привязка событий
function bindEvents() {
  document.getElementById('save-settings').addEventListener('click', saveSettings);
  document.getElementById('clear-btn').addEventListener('click', clearData);
  document.getElementById('export-btn').addEventListener('click', exportData);
}