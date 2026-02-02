# 📦 Chrome Extension Files

> **RUM Data Collector v1.1.1** - Chrome Extension для мониторинга производительности веб-приложений

## 📋 **Содержимое папки**

### **🔧 Основные файлы расширения**

| Файл | Назначение | Описание |
|------|------------|----------|
| `manifest.json` | **Манифест расширения** | Manifest V3 с managed storage поддержкой |
| `manifest-debug.json` | **Отладочная версия** | Версия для разработки с дополнительными разрешениями |
| `schema.json` | **Схема managed storage** | JSON Schema для корпоративных политик Chrome |

### **⚙️ JavaScript компоненты**

| Файл | Тип | Назначение |
|------|-----|------------|
| `background.js` | **Service Worker** | Агрегация данных, экспорт отчетов, отправка на сервер |
| `content.js` | **Content Script** | Сбор Web Vitals, Long Tasks, Error Rate на страницах |
| `popup.js` | **Popup Script** | Интерфейс настроек и отображения метрик |

### **🎨 Пользовательский интерфейс**

| Файл | Назначение |
|------|------------|
| `popup.html` | HTML структура popup интерфейса |
| `popup.css` | Стили popup с цветовой индикацией источников имени ПК |

### **🖼️ Ресурсы**

| Файл | Размер | Назначение |
|------|--------|------------|
| `icon16.svg` | 16x16 | Иконка в панели расширений |
| `icon48.svg` | 48x48 | Иконка в списке расширений |
| `icon128.svg` | 128x128 | Иконка в Chrome Web Store |

## 🚀 **Установка расширения**

### **🔧 Режим разработчика (рекомендуется)**

1. **Откройте Chrome** и перейдите в `chrome://extensions/`
2. **Включите "Developer mode"** в правом верхнем углу
3. **Нажмите "Load unpacked"** ("Загрузить распакованное расширение")
4. **Выберите эту папку** (`chrome-extension/`)
5. **Расширение установлено!** Скопируйте Extension ID для скриптов

### **📦 Упаковка в .crx (опционально)**

```bash
# В chrome://extensions/
1. Нажмите "Pack extension"
2. Выберите папку chrome-extension/
3. Создастся .crx файл для распространения
```

## ⚙️ **Конфигурация**

### **🏢 Корпоративные настройки (managed storage)**

Расширение поддерживает автоматическую настройку через Chrome Enterprise Policy:

```json
{
  "customPCName": "BOXV_1",
  "serverUrl": "https://rum.company.com/api", 
  "rumEnabled": true,
  "organizationName": "IT Company Ltd",
  "department": "Development",
  "location": "Moscow Office"
}
```

**Путь в реестре:**
```
HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\{EXTENSION_ID}\policy
```

### **👤 Пользовательские настройки**

Если managed storage не настроен, пользователи могут:
- Включить/выключить сбор данных
- Указать URL RUM сервера  
- Просматривать автоматически определенное имя ПК

## 📊 **Собираемые метрики**

### **🎯 Core Web Vitals** (отправляются через 10с после загрузки)
- **LCP** (Largest Contentful Paint) - время загрузки основного контента
- **INP** (Interaction to Next Paint) - отзывчивость интерфейса  
- **CLS** (Cumulative Layout Shift) - стабильность макета
- **TTFB** (Time to First Byte) - время до первого байта
- **URL** - URL страницы для анализа по конкретным адресам

### **⚡ Performance Metrics** (отправляются каждые 30с)
- **Long Tasks** - доля времени блокировки главного потока
- **Error Rate** - частота JavaScript ошибок  
- **Click-to-Card** - кастомная метрика времени от клика до появления карточки
- **URL** - URL страницы для детального анализа производительности

### **🖥️ PC Identification**
- **Приоритет:** Managed Storage → WebRTC → Системная генерация
- **Формат:** `BOXV_1_Windows10_Chrome120_1920x1080-HASH`
- **Системная информация:** ОС, браузер, разрешение экрана, timezone

## 🔧 **Техническая реализация**

### **📦 Manifest V3 особенности**
```json
{
  "manifest_version": 3,
  "permissions": ["activeTab", "storage", "scripting", "downloads", "tabs"],
  "storage": {
    "managed_schema": "schema.json"  // v1.1.0 - исправлено
  },
  "background": {
    "service_worker": "background.js"  // Вместо background page
  }
}
```

### **🔄 Поток данных**
```
Content Script → Background Service Worker → RUM Server → Prometheus
     ↓                    ↓                      ↓            ↓
Web Vitals        Агрегация данных       HTTP POST    Time Series DB
Long Tasks        Экспорт отчетов       JSON Format   PromQL Queries  
Error Rate        Local Storage         /rum-endpoint  Grafana Dashboards
```

### **🛡️ Безопасность**
- ✅ Минимальные разрешения (только необходимые)
- ✅ HTTPS только для отправки данных
- ✅ Валидация входящих данных
- ✅ Защита от XSS через Content Security Policy
- ✅ Анонимизированные PC идентификаторы (хэши)

## 🔍 **Отладка**

### **📋 Проверка работы расширения**

1. **Откройте DevTools** (F12) на любой веб-странице
2. **Console вкладка** - ищите сообщения:
   ```
   Optimized RUM Data Collector loaded for: https://example.com
   Managed storage settings found: {customPCName: "BOXV_1"}
   Using managed storage PC name: BOXV_1
   PC Identifier generated: BOXV_1_Windows10_Chrome120_1920x1080-ABC123
   ```

3. **Network вкладка** - ищите POST запросы к RUM серверу
4. **chrome://policy/** - проверьте корпоративные политики

### **⚠️ Частые проблемы**

| Проблема | Решение |
|----------|---------|
| **Расширение не загружается** | Проверьте `chrome://extensions/` на ошибки |
| **Managed storage не работает** | Убедитесь что `schema.json` корректный и Extension ID правильный |
| **Метрики не отправляются** | Проверьте URL сервера и Network вкладку в DevTools |
| **Отображается 0.0.0.0** | Проблема с WebRTC - используйте managed storage |

### **🔧 Файлы для отладки**

- `manifest-debug.json` - версия с дополнительными разрешениями
- Console логи в DevTools для диагностики
- `chrome://extensions/` → Details → "Inspect views: service worker"

## 📈 **Версии и изменения**

### **v1.1.1 (Октябрь 2024)**
- ⬆️ **Перемещено имя ПК** - из настроек в header popup для лучшей видимости
- 🧹 **Упрощен интерфейс** - убраны корпоративные термины из UI
- 📊 **Добавлен URL tracking** - все метрики содержат URL страницы
- 🔍 **Улучшена аналитика** - возможность анализа по конкретным страницам

### **v1.1.0 (Октябрь 2024)**
- ✅ **Исправлен manifest.json** - добавлен managed_schema  
- ✅ **Упрощен schema.json** - убраны несовместимые атрибуты
- ✅ **Исправлена логика content.js** - приоритет managed storage > WebRTC
- ✅ **Обновлен popup интерфейс** - автоматическое отображение имени ПК
- ✅ **Цветовая индикация** - источник определения имени ПК

### **v1.0.0**
- ✅ Базовая функциональность RUM сбора
- ✅ Web Vitals + агрегированные метрики
- ✅ PC идентификация
- ✅ Корпоративные политики

## 🎯 **Готово к использованию**

Эта папка содержит **полнофункциональное Chrome-расширение**, готовое для:

- 🏠 **Домашнего использования** - установка через Developer mode
- 🏢 **Корпоративного развертывания** - через managed storage политики  
- 👨‍💻 **Разработки** - исходный код с комментариями
- 📊 **Мониторинга** - интеграция с RUM серверами

**Все улучшения v1.1.1 применены и протестированы!** 🚀

### 🆕 **Основные изменения v1.1.1:**
- 🎨 **Лучший UX:** имя ПК сразу видно в header
- 📊 **URL аналитика:** детальный анализ производительности по страницам  
- 🧹 **Упрощенный интерфейс:** убраны корпоративные термины

