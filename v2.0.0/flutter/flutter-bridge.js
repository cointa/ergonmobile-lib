/**
 * UNIVERSAL BRIDGE - postMessage Based
 * Version: 1.0.0
 * Encoding: UTF-8
 */

(function(window) {
  'use strict';

  if (window.__bridge) return;

  var isIOS = /iPad|iPhone|iPod/.test(window.navigator.userAgent) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (isIOS) {
    function fixFastClickInputFocus() {
      if (!window.FastClick) return;
      var originalFocus = window.FastClick.prototype.focus;
      window.FastClick.prototype.focus = function(targetElement) {
        // FastClick's setSelectionRange alone does not focus WKWebView inputs.
        if (targetElement.tagName === 'INPUT' || targetElement.tagName === 'TEXTAREA') {
          targetElement.focus();
        }
        return originalFocus.call(this, targetElement);
      };
    }
    // Remote templates load this bridge before Onsen; the local app after it.
    if (window.FastClick) fixFastClickInputFocus();
    else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fixFastClickInputFocus, { once: true });
    }
  }

  // Config
  var BRIDGE_CONFIG = {
    timeout: 30000,  // 30 secondi per camera/media operations
    maxRetries: 3
  };

  var requestIdCounter = 0;
  var pendingRequests = new Map();

  function legacyPlatformToken() {
    if (/Android/i.test(window.navigator.userAgent)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(window.navigator.userAgent)) return 'iOS';
    if (window.__ergonDesktop) return 'Windows';
    return 'browser';
  }

  function bridgeUserAgent() {
    var version = (window.__ergonAppVersion || '').toString();
    var platform = (window.device && window.device.platform ? window.device.platform : legacyPlatformToken()).toString();
    var platformValue = platform.toLowerCase() === 'android'
      ? 'android'
      : (platform.toLowerCase() === 'ios' ? 'ios' : (window.__ergonDesktop ? 'windows' : 'web'));
    var appVersion = version ? '; app-version=' + version : '';
    return 'ergonapp ergonapp-flutter' + appVersion + '; platform=' + platformValue + ';';
  }

  function generateRequestId() {
    return 'req_' + Date.now() + '_' + (++requestIdCounter);
  }

  function isDebugEnabled() {
    var state = window.__ergonDevTools;
    return !!(state && state.version === 1 &&
      ['debugAllowed', 'developerAllowed', 'debugEnabled', 'developerEnabled']
        .every(function(key) { return typeof state[key] === 'boolean'; }) &&
      state.debugAllowed === true && state.debugEnabled === true);
  }

  var safeLogEvents = [
    'Invio comando', 'Ricevuta risposta per', 'Successo', 'HTTP Header',
    'HTTP setCookie', 'HTTP Request', 'InAppBrowser.open', 'FileEntry.file',
    'FileEntry.createWriter', 'FileEntry.remove', 'resolveLocalFileSystemURL',
    'FileTransfer.upload', 'Device info caricato',
    'Bridge postMessage caricato e pronto!', 'Bridge inizializzato e in attesa di platformReady'
  ];
  function log(message, level) {
    if (!isDebugEnabled() && level !== 'error') return;

    var prefix = {
      'info': '[INFO]',
      'warn': '[WARN]',
      'error': '[ERROR]',
      'success': '[OK]'
    }[level || 'info'] || '[LOG]';

    // Print fixed labels only, never raw headers, URLs, payloads or exceptions.
    var event = safeLogEvents.find(function(label) {
      return typeof message === 'string' &&
        (message === label || message.indexOf(label + ':') === 0);
    });
    console.log(prefix + ' [BRIDGE] ' + (event || 'Evento bridge (dettagli omessi)'));
  }

  function sendCommand(command, data, options) {
    if (window.__ergonDesktop &&
        (/^qrScanner/.test(command) ||
         (command === 'cameraTakePicture' && !(window.__ergonCapabilities && window.__ergonCapabilities.cameraCapture)) ||
         /^capture/.test(command) || command === 'audioRecorderRecord')) {
      return Promise.reject(new Error('Funzionalità non disponibile su desktop'));
    }
    data = data || {};
    options = options || {};
    return new Promise(function(resolve, reject) {
      var requestId = generateRequestId();
      log('Invio comando: ' + command + ' [' + requestId + ']');

      var effectiveTimeout = options.timeout === 0 ? 0 : (options.timeout || BRIDGE_CONFIG.timeout);
      var timeoutId = null;

      if (effectiveTimeout > 0) {
        timeoutId = setTimeout(function() {
          pendingRequests.delete(requestId);
          reject(new Error('Timeout: ' + command + ' non ha risposto entro ' + effectiveTimeout + 'ms'));
        }, effectiveTimeout);
      }

      pendingRequests.set(requestId, {
        resolve: resolve,
        reject: reject,
        timeoutId: timeoutId,
        command: command,
        timestamp: Date.now()
      });

      var message = {
        type: 'BRIDGE_REQUEST',
        id: requestId,
        command: command,
        data: data,
        timestamp: Date.now()
      };

      window.postMessage(message, '*');
    });
  }

  window.addEventListener('message', function(event) {
    var message = event.data;
    if (!message || message.type !== 'BRIDGE_RESPONSE') return;

    log('Ricevuta risposta per: ' + message.id);

    var pending = pendingRequests.get(message.id);
    if (!pending) {
      log('Nessuna richiesta in attesa per ID: ' + message.id, 'warn');
      return;
    }

    clearTimeout(pending.timeoutId);
    pendingRequests.delete(message.id);

    var error = message.error || (window.__ergonLegacyCordova && message.data && message.data.error);
    if (error) {
      log('Errore: ' + error, 'error');
      pending.reject(new Error(error));
    } else {
      log('Successo: ' + pending.command, 'success');
      pending.resolve(message.data);
    }
  });

  // Device API
  if (!window.device) window.device = {};

  // Network Interface API
  window.networkinterface = window.networkinterface || {};
  window.networkinterface.getWiFiIPAddress = function(successCallback, errorCallback) {
    log('networkinterface.getWiFiIPAddress');
    sendCommand('getWiFiIPAddress', {}, { timeout: window.__ergonDesktop ? 15000 : 4000 })
      .then(function(result) {
        if (!result || !result.ip) {
          throw new Error('WiFi IP non disponibile');
        }
        successCallback && successCallback({
          ip: result.ip,
          subnet: result.subnet || '255.255.255.0'
        });
      })
      .catch(function(error) {
        log('networkinterface.getWiFiIPAddress error: ' + error.message, 'error');
        errorCallback && errorCallback(error.message);
      });
  };

  // Cordova API
  window.cordova = window.cordova || {};
  window.cordova.file = { dataDirectory: 'cdvfile://localhost/persistent/' };
  window.cordova.plugin = window.cordova.plugin || {};

  // HTTP Plugin
  window.cordova.plugin.http = {
    _globalHeaders: {},
    setHeader: function(key, value) {
      if (key && key.toLowerCase() === 'user-agent') {
        value = bridgeUserAgent();
      }
      log('HTTP Header');
      this._globalHeaders[key] = value;
    },
    setCookie: function(url, cookie, options) {
      log('HTTP setCookie');
      sendCommand('httpSetCookie', { url: url, cookie: cookie, options: options });
    },
    request: function(url, options, success, failure) {
      log('HTTP Request');
      var requestData = {
        url: url,
        method: options.method || 'GET',
        data: options.data || {},
        headers: Object.assign({}, this._globalHeaders, options.headers || {})
      };
      sendCommand('httpRequest', requestData)
        .then(function(response) {
          (response.status >= 200 && response.status < 300) ? success(response) : failure(response);
        })
        .catch(function(error) {
          var errorData = {
            status: -1,
            error: error.message,
            headers: requestData.headers,
            url: requestData.url
          };
          failure(errorData);
        });
    },
    get: function(url, params, headers, success, failure) {
      this.request(url, { method: 'GET', data: params, headers: headers }, success, failure);
    },
    post: function(url, data, headers, success, failure) {
      this.request(url, { method: 'POST', data: data, headers: headers }, success, failure);
    }
  };

  // InAppBrowser
  window.cordova.InAppBrowser = {
    open: function(url, target, options) {
      log('InAppBrowser.open: ' + url);
      sendCommand('inAppBrowserOpen', { url: url, target: target || '_system', options: options || '' });
    }
  };

  // Exit App
  window.cordova.plugins = window.cordova.plugins || {};
  window.cordova.plugins.exit = function() { return sendCommand('exitApp'); };
  window.navigator.app = window.navigator.app || {};
  window.navigator.app.exitApp = function() { return sendCommand('exitApp'); };

  // Keyboard
  window.cordova.plugins.Keyboard = {
    show: function() {
      log('Keyboard.show');
      return sendCommand('keyboardShow');
    },
    hide: function() {
      log('Keyboard.hide');
      return sendCommand('keyboardHide');
    },
    requestWebViewFocus: function() {
      log('Keyboard.requestWebViewFocus');
      return sendCommand('requestWebViewFocus');
    },
    close: function() {
      log('Keyboard.close (aliased to hide)');
      return this.hide();
    },
    // Altri metodi possono essere aggiunti qui se necessario
    onshow: function() {},
    onhide: function() {}
  };

  // QR Scanner
  window.QRScanner = {
    prepare: function(callback) {
      log('QRScanner prepare');
      callback(null, { authorized: true });
    },
    scan: function(callback) {
      log('QRScanner scan');
      sendCommand('qrScannerRequest', {}, { timeout: 0 })
        .then(function(response) { callback(null, response.result || ''); })
        .catch(function(error) { callback(error); });
    },
    show: function(callback) {
      log('QRScanner show');
      callback && callback({ showing: true });
    },
    hide: function(callback) {
      log('QRScanner hide');
      callback && callback({ hidden: true });
    },
    destroy: function(callback) {
      log('QRScanner destroy');
      callback && callback({ destroyed: true });
    },
    enableLight: function(callback) {
      log('QRScanner enableLight');
      callback && callback(null, { enabled: true });
    },
    disableLight: function(callback) {
      log('QRScanner disableLight');
      callback && callback(null, { disabled: true });
    }
  };

  // FCM
  window.FCM = {
    onNotification: function(callback) {
      log('FCM onNotification registrato');
      window._fcmNotificationCallback = callback;
      var pending = window._pendingFcmNotifications || [];
      window._pendingFcmNotifications = [];
      pending.forEach(function(data) {
        callback(data);
      });
    },
    subscribeToTopic: function(topic) {
      return sendCommand('fcmSubscribe', { topic: topic });
    },
    unsubscribeFromTopic: function(topic) {
      return sendCommand('fcmUnsubscribe', { topic: topic });
    },
    requestPermission: function() {
      return sendCommand('fcmRequestPermission');
    },
    requestPushPermission: function() {
      return this.requestPermission();
    },
    getToken: function() {
      return sendCommand('fcmGetToken');
    },
    diagnostics: function() {
      return sendCommand('fcmDiagnostics');
    }
  };

  // App Version
  window.getAppVersion = function() {
    return sendCommand('getAppVersion').then(function(result) {
      // Ritorna solo la stringa della versione, non l'oggetto
      var version = result.version || result;
      window.__ergonAppVersion = version;
      if (window.cordova && window.cordova.plugin && window.cordova.plugin.http) {
        window.cordova.plugin.http.setHeader('User-Agent', bridgeUserAgent());
      }
      return version;
    });
  };

  // Cache Clear
  window.CacheClear = function(success, failure) {
    log('CacheClear chiamato');
    if ('caches' in window) {
      caches.keys()
        .then(function(names) {
          return Promise.all(names.map(function(name) {
            return caches.delete(name);
          }));
        })
        .then(function() {
          log('Cache pulita con successo', 'success');
          success && success();
        })
        .catch(function(error) {
          log('Errore pulizia cache: ' + error, 'error');
          failure && failure(error);
        });
    } else {
      log('Caches API non disponibile', 'warn');
      success && success();
    }
  };
  window.navigator.app.clearCache = window.CacheClear;

  // File System API
  window.LocalFileSystem = { PERSISTENT: 1, TEMPORARY: 0 };

  function createFileEntry(path, filesystem) {
    var cleanPath = '/' + path.replace(/^\/+/, '');

    return {
      isFile: true,
      isDirectory: false,
      name: path.split('/').filter(Boolean).pop() || 'file',
      fullPath: cleanPath,
      filesystem: filesystem,

      file: function(successCallback, errorCallback) {
        log('FileEntry.file: ' + this.fullPath);

        // Determina se il file è binario dall'estensione
        var ext = this.name.split('.').pop().toLowerCase();
        var isBinary = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'avi', 'mov', 'm4a', 'mp3', 'wav'].indexOf(ext) !== -1;
        var command = isBinary ? 'fileReadAsDataURL' : 'fileRead';

        sendCommand(command, { path: cleanPath })
          .then(function(result) {
            // Controlla se c'è un errore nel result
            if (result.error) {
              log('Errore lettura file: ' + result.error, 'error');
              errorCallback && errorCallback({ code: result.code || 1, message: result.error });
              return;
            }

            var originalData = result.data;
            var data = originalData;
            var mimeType = 'application/octet-stream';
            var dataURL = null;

            // Estrai mime type dal data URL se presente
            if (isBinary && data.indexOf('data:') === 0) {
              // Salva il data URL completo per uso diretto
              dataURL = data;

              var match = data.match(/^data:([^;]+);base64,/);
              if (match) {
                mimeType = match[1];
                // Rimuovi il prefisso data URL per creare il Blob
                data = data.substring(data.indexOf(',') + 1);
              }
            } else if (!isBinary) {
              mimeType = 'text/plain';
            }

            // Crea Blob appropriato
            var blob;
            if (isBinary) {
              // Converti base64 a binary string
              var binaryString = atob(data);
              var len = binaryString.length;
              var bytes = new Uint8Array(len);
              for (var i = 0; i < len; i++) {
                bytes[i] = binaryString.charCodeAt(i);
              }
              blob = new Blob([bytes], { type: mimeType });
            } else {
              blob = new Blob([data], { type: mimeType });
            }

            // Crea File object con proprietà Cordova-specific
            var file = new File([blob], this.name, {
              type: mimeType,
              lastModified: Date.now()
            });

            // Aggiungi proprietà Cordova-like
            file.fullPath = this.fullPath;
            file.localURL = 'file://' + this.fullPath;
            file.start = 0;
            file.end = blob.size;

            // CRITICAL: Aggiungi data URL come proprietà per accesso diretto
            // Questo permette al codice server di usare file.dataURL invece di FileReader
            if (dataURL) {
              file.dataURL = dataURL;
              // Alcuni codici potrebbero cercare anche "data"
              file.data = dataURL;
            }

            // Override slice per compatibilità
            file.slice = function(start, end) {
              return blob.slice(start || 0, end || blob.size, mimeType);
            };

            log('File object creato: ' + file.name + ' (' + file.size + ' bytes, type: ' + file.type + ')');
            successCallback && successCallback(file);
          }.bind(this))
          .catch(function(error) {
            log('Errore lettura file: ' + error, 'error');
            errorCallback && errorCallback({ code: 1, message: error.message });
          });
      },

      createWriter: function(successCallback, errorCallback) {
        log('FileEntry.createWriter: ' + this.fullPath);
        var filePath = cleanPath;

        var writer = {
          position: 0,
          length: 0,
          readyState: 0,
          error: null,
          onwritestart: null,
          onprogress: null,
          onwrite: null,
          onabort: null,
          onerror: null,
          onwriteend: null,

          write: function(blob) {
            var reader = new FileReader();
            reader.onloadend = function() {
              sendCommand('fileWrite', { path: filePath, data: reader.result })
                .then(function(result) {
                  if (result.error) {
                    log('Errore scrittura: ' + result.error, 'error');
                    writer.onerror && writer.onerror({ message: result.error });
                  } else {
                    log('File scritto: ' + filePath + ' (' + result.size + ' bytes)', 'success');
                    writer.onwriteend && writer.onwriteend();
                  }
                })
                .catch(function(error) {
                  log('Errore scrittura: ' + error, 'error');
                  writer.onerror && writer.onerror(error);
                });
            };
            reader.onerror = function(error) {
              log('Errore lettura blob: ' + error, 'error');
              writer.onerror && writer.onerror(error);
            };
            reader.readAsText(blob);
          },

          seek: function(offset) {
            this.position = offset;
          },
          truncate: function(size) {
            log('FileWriter.truncate: ' + size);
          },
          abort: function() {
            log('FileWriter.abort');
          }
        };

        successCallback && successCallback(writer);
      },

      remove: function(successCallback, errorCallback) {
        log('FileEntry.remove: ' + this.fullPath);
        sendCommand('fileDelete', { path: cleanPath })
          .then(function() {
            successCallback && successCallback();
          })
          .catch(function(error) {
            errorCallback && errorCallback({ message: error.message });
          });
      }
    };
  }

  function createDirectoryEntry(path, filesystem) {
    var cleanPath = '/' + path.replace(/^\/+/, '').replace(/\/+$/, '');

    return {
      isFile: false,
      isDirectory: true,
      name: path.split('/').filter(Boolean).pop() || 'root',
      fullPath: cleanPath || '/',
      filesystem: filesystem,

      getFile: function(filename, options, successCallback, errorCallback) {
        log('DirectoryEntry.getFile: ' + filename);
        var filePath = (this.fullPath === '/' ? '/' : this.fullPath + '/') + filename;
        var fileEntry = createFileEntry(filePath, this.filesystem);

        if (options && options.create) {
          // NON scrivere nulla, il file verrà creato quando serve
          // Ritorna subito il fileEntry
          successCallback && successCallback(fileEntry);
        } else {
          sendCommand('fileExists', { path: filePath })
            .then(function(result) {
              if (result.exists) {
                successCallback && successCallback(fileEntry);
              } else {
                errorCallback && errorCallback({ code: 1, message: 'NOT_FOUND_ERR' });
              }
            })
            .catch(function(error) {
              errorCallback && errorCallback({ code: 1, message: error.message });
            });
        }
      },

      getDirectory: function(dirname, options, successCallback, errorCallback) {
        log('DirectoryEntry.getDirectory: ' + dirname);
        var dirPath = (this.fullPath === '/' ? '/' : this.fullPath + '/') + dirname;
        var dirEntry = createDirectoryEntry(dirPath, this.filesystem);
        successCallback && successCallback(dirEntry);
      },

      createReader: function() {
        log('DirectoryEntry.createReader');
        return {
          readEntries: function(successCallback, errorCallback) {
            successCallback && successCallback([]);
          }
        };
      },

      removeRecursively: function(successCallback, errorCallback) {
        log('DirectoryEntry.removeRecursively: ' + this.fullPath);
        sendCommand('directoryRemove', { path: this.fullPath })
          .then(function() {
            successCallback && successCallback();
          })
          .catch(function(error) {
            errorCallback && errorCallback({ message: error.message });
          });
      }
    };
  }

  var FileSystemMock = {
    name: 'persistent',
    root: null
  };
  FileSystemMock.root = createDirectoryEntry('', FileSystemMock);

  function normalizeFileSystemPath(url) {
    var path = (url || '')
      .replace('cdvfile://localhost/persistent/', '')
      .replace('file://', '')
      .replace(/^data\/data\//, '');

    // Native picker/camera paths are absolute and must stay absolute.
    // Cordova persistent paths remain relative to the app data directory.
    if (path.charAt(0) !== '/') {
      path = path.replace(/^\/+/, '');
    }

    return path;
  }

  window.resolveLocalFileSystemURL = function(url, successCallback, errorCallback) {
    log('resolveLocalFileSystemURL: ' + url);
    var path = normalizeFileSystemPath(url);
    var isDirectory = url.endsWith('/') || path === '' || !path.includes('.');

    if (isDirectory) {
      // Per le directory, ritorna subito il DirectoryEntry
      successCallback && successCallback(createDirectoryEntry(path, FileSystemMock));
    } else {
      // CORREZIONE: Per i file, controlla prima se esistono
      sendCommand('fileExists', { path: path })
        .then(function(result) {
          if (result.exists) {
            // Il file esiste, ritorna il FileEntry
            successCallback && successCallback(createFileEntry(path, FileSystemMock));
          } else {
            // Il file NON esiste, chiama errorCallback
            log('File non trovato: ' + path, 'error');
            errorCallback && errorCallback({ code: 1, message: 'File non trovato' });
          }
        })
        .catch(function(error) {
          log('Errore verifica file: ' + error, 'error');
          errorCallback && errorCallback({ code: 1, message: error.message });
        });
    }
  };

  window.requestFileSystem = function(type, size, successCallback, errorCallback) {
    log('requestFileSystem: type=' + type + ', size=' + size);
    successCallback && successCallback(FileSystemMock);
  };

  // ====================================================================
  // CAMERA PLUGIN
  // ====================================================================
  if (!window.Camera) {
    window.Camera = {
      DestinationType: {
        DATA_URL: 0,
        FILE_URI: 1,
        NATIVE_URI: 2
      },
      EncodingType: {
        JPEG: 0,
        PNG: 1
      },
      MediaType: {
        PICTURE: 0,
        VIDEO: 1,
        ALLMEDIA: 2
      },
      PictureSourceType: {
        PHOTOLIBRARY: 0,
        CAMERA: 1,
        SAVEDPHOTOALBUM: 2
      },
      Direction: {
        BACK: 0,
        FRONT: 1
      }
    };
  }

  if (!navigator.camera) {
    navigator.camera = {
      getPicture: function(successCallback, errorCallback, options) {
        log('Camera.getPicture chiamato con options: ' + JSON.stringify(options));

        var sourceType = options.sourceType !== undefined ? options.sourceType : Camera.PictureSourceType.CAMERA;
        var mediaType = options.mediaType !== undefined ? options.mediaType : Camera.MediaType.PICTURE;

        var command = 'cameraTakePicture';
        if (sourceType === Camera.PictureSourceType.PHOTOLIBRARY ||
            sourceType === Camera.PictureSourceType.SAVEDPHOTOALBUM) {
          if (mediaType === Camera.MediaType.VIDEO) {
            command = 'cameraPickVideo';
          } else if (mediaType === Camera.MediaType.ALLMEDIA) {
            command = 'cameraPickMedia';
          } else {
            command = 'cameraPickImage';
          }
        }

        sendCommand(command, {
          quality: options.quality || 50,
          destinationType: options.destinationType || Camera.DestinationType.FILE_URI,
          sourceType: sourceType,
          targetWidth: options.targetWidth || -1,
          targetHeight: options.targetHeight || -1,
          encodingType: options.encodingType || Camera.EncodingType.JPEG,
          mediaType: mediaType,
          allowEdit: options.allowEdit || false,
          correctOrientation: options.correctOrientation || false,
          saveToPhotoAlbum: options.saveToPhotoAlbum || false
        }, { timeout: 0 })  // Nessun timeout per operazioni camera
        .then(function(result) {
          log('Camera.getPicture success: ' + result.filePath, 'success');
          successCallback && successCallback(result.filePath);
        })
        .catch(function(error) {
          log('Camera.getPicture error: ' + error.message, 'error');
          errorCallback && errorCallback(error.message);
        });
      },

      cleanup: function(successCallback, errorCallback) {
        log('Camera.cleanup chiamato');
        successCallback && successCallback();
      }
    };
  }

  // ====================================================================
  // CAPTURE PLUGIN (Video/Audio/Image Capture)
  // ====================================================================
  if (!navigator.device) navigator.device = {};

  if (!navigator.device.capture) {
    navigator.device.capture = {
      captureVideo: function(successCallback, errorCallback, options) {
        log('Capture.captureVideo chiamato con options: ' + JSON.stringify(options));

        sendCommand('captureVideo', {
          limit: (options && options.limit) || 1,
          duration: (options && options.duration) || 0
        }, { timeout: 0 })  // Nessun timeout per capture video
        .then(function(result) {
          log('Capture.captureVideo success', 'success');
          var mediaFiles = result.files.map(function(file) {
            return {
              name: file.name,
              fullPath: file.fullPath,
              type: file.type,
              lastModifiedDate: new Date(file.lastModified),
              size: file.size
            };
          });
          successCallback && successCallback(mediaFiles);
        })
        .catch(function(error) {
          log('Capture.captureVideo error: ' + error.message, 'error');
          errorCallback && errorCallback(error.message);
        });
      },

      captureImage: function(successCallback, errorCallback, options) {
        log('Capture.captureImage chiamato');

        sendCommand('captureImage', {
          limit: (options && options.limit) || 1
        }, { timeout: 0 })  // Nessun timeout per capture image
        .then(function(result) {
          log('Capture.captureImage success', 'success');
          var mediaFiles = result.files.map(function(file) {
            return {
              name: file.name,
              fullPath: file.fullPath,
              type: file.type,
              lastModifiedDate: new Date(file.lastModified),
              size: file.size
            };
          });
          successCallback && successCallback(mediaFiles);
        })
        .catch(function(error) {
          log('Capture.captureImage error: ' + error.message, 'error');
          errorCallback && errorCallback(error.message);
        });
      },

      captureAudio: function(successCallback, errorCallback, options) {
        log('Capture.captureAudio chiamato');

        sendCommand('captureAudio', {
          limit: (options && options.limit) || 1,
          duration: (options && options.duration) || 0
        }, { timeout: 0 })  // Nessun timeout per capture audio
        .then(function(result) {
          log('Capture.captureAudio success', 'success');
          var mediaFiles = result.files.map(function(file) {
            return {
              name: file.name,
              fullPath: file.fullPath,
              type: file.type,
              lastModifiedDate: new Date(file.lastModified),
              size: file.size
            };
          });
          successCallback && successCallback(mediaFiles);
        })
        .catch(function(error) {
          log('Capture.captureAudio error: ' + error.message, 'error');
          errorCallback && errorCallback(error.message);
        });
      }
    };
  }

  // ====================================================================
  // AUDIO RECORDER PLUGIN (Custom)
  // ====================================================================
  if (!navigator.device.audiorecorder) {
    navigator.device.audiorecorder = {
      recordAudio: function(successCallback, errorCallback, duration) {
        log('AudioRecorder.recordAudio chiamato con duration: ' + duration);

        sendCommand('audioRecorderRecord', {
          duration: duration || 0
        }, { timeout: 0 })  // Nessun timeout per audio recorder
        .then(function(result) {
          log('AudioRecorder.recordAudio success', 'success');
          var jsonResult = JSON.stringify({
            full_path: result.filePath,
            name: result.fileName,
            type: result.mimeType
          });
          successCallback && successCallback(jsonResult);
        })
        .catch(function(error) {
          log('AudioRecorder.recordAudio error: ' + error.message, 'error');
          errorCallback && errorCallback(error.message);
        });
      }
    };
  }

  // ====================================================================
  // FILE TRANSFER PLUGIN
  // ====================================================================

  window.FileUploadOptions = function() {
    this.fileKey = 'file';
    this.fileName = 'image.jpg';
    this.mimeType = 'image/jpeg';
    this.params = null;
    this.headers = null;
    this.httpMethod = 'POST';
    this.chunkedMode = true;
  };

  window.FileTransferError = function(code, source, target, httpStatus, body) {
    this.code = code;
    this.source = source;
    this.target = target;
    this.http_status = httpStatus;
    this.body = body;
    this.exception = null;
  };

  window.FileTransferError.FILE_NOT_FOUND_ERR = 1;
  window.FileTransferError.INVALID_URL_ERR = 2;
  window.FileTransferError.CONNECTION_ERR = 3;
  window.FileTransferError.ABORT_ERR = 4;
  window.FileTransferError.NOT_MODIFIED_ERR = 5;

  window.FileTransfer = function() {
    this.onprogress = null;
  };

  window.FileTransfer.prototype.upload = function(filePath, server, successCallback, errorCallback, options, trustAllHosts) {
    log('FileTransfer.upload chiamato: ' + filePath + ' -> ' + server);

    options = options || new FileUploadOptions();

    // Invia tutti i parametri necessari al lato nativo per l'upload
    sendCommand('fileUpload', {
      filePath: filePath,
      serverUrl: server,
      fileKey: options.fileKey || 'file',
      fileName: options.fileName || (filePath.split('/').pop() || 'file'),
      mimeType: options.mimeType,
      params: options.params,
      headers: options.headers
    }, { timeout: 0 }) // Nessun timeout, gestito da Flutter
    .then(function(result) {
      log('FileTransfer: Upload completato con status ' + result.responseCode, 'success');

      var uploadResult = {
        bytesSent: result.bytesSent,
        responseCode: result.responseCode,
        response: result.response,
        headers: {} // Flutter non ritorna headers della response direttamente qui
      };

      if (result.responseCode >= 200 && result.responseCode < 300) {
        successCallback && successCallback(uploadResult);
      } else {
        log('FileTransfer: Upload fallito con status ' + result.responseCode, 'error');
        errorCallback && errorCallback(new FileTransferError(
          FileTransferError.CONNECTION_ERR,
          filePath,
          server,
          result.responseCode,
          result.response
        ));
      }
    })
    .catch(function(error) {
      log('FileTransfer: Errore upload: ' + error.message, 'error');
      errorCallback && errorCallback(new FileTransferError(
        FileTransferError.CONNECTION_ERR,
        filePath,
        server,
        0, // Status sconosciuto in caso di errore di rete generale
        error.message
      ));
    });
  };

  window.FileTransfer.prototype.download = function(source, target, successCallback, errorCallback, trustAllHosts, options) {
    log('FileTransfer.download non implementato');
    errorCallback && errorCallback(new FileTransferError(
      FileTransferError.NOT_MODIFIED_ERR,
      source,
      target,
      0,
      'Download not implemented'
    ));
  };

  window.FileTransfer.prototype.abort = function() {
    log('FileTransfer.abort chiamato');
  };

  // ====================================================================
  // FIX: Cordova-like deviceready behavior
  // Cordova chiamava i listener anche se deviceready era già stato dispatched
  // ====================================================================
  var deviceReadyFired = false;
  var deviceReadyCallbacks = [];
  var platformReadyReceived = false;
  var bridgeReadyInterval = null;

  // Override di addEventListener per intercettare deviceready
  var originalAddEventListener = document.addEventListener;
  document.addEventListener = function(type, listener, options) {
    if (type === 'deviceready') {
      log('Listener deviceready registrato' + (deviceReadyFired ? ' (deviceready già fired, calling immediately)' : ''));
      
      if (deviceReadyFired) {
        // deviceready già dispatched, chiama il listener immediatamente
        setTimeout(function() {
          log('Chiamata immediata listener deviceready (già fired)');
          if (typeof listener === 'function') listener.call(document, new Event('deviceready'));
          else if (listener && typeof listener.handleEvent === 'function') listener.handleEvent(new Event('deviceready'));
        }, 0);
      } else {
        // deviceready non ancora dispatched, registra normalmente
        deviceReadyCallbacks.push(listener);
        originalAddEventListener.call(document, type, listener, options);
      }
    } else {
      // Altri eventi, comportamento normale
      originalAddEventListener.call(document, type, listener, options);
    }
  };

  // Funzione helper per dispatch deviceready
  function dispatchDeviceReady() {
    if (!deviceReadyFired) {
      deviceReadyFired = true;
      log('Dispatching deviceready (prima volta)', 'success');
      document.dispatchEvent(new Event('deviceready'));
      log('Event deviceready dispatched', 'success');
    }
  }

  // Initialization
  function initialize() {
    log('Bridge inizializzato e in attesa di platformReady');

    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'PLATFORM_READY') {
        window.__ergonCapabilities = event.data.capabilities || window.__ergonCapabilities;
        if (platformReadyReceived) {
          return;
        }

        platformReadyReceived = true;
        if (bridgeReadyInterval) {
          clearInterval(bridgeReadyInterval);
          bridgeReadyInterval = null;
        }

        log('Piattaforma pronta! Caricamento device info...', 'success');

        Promise.all([
          sendCommand('getDevicePlatform'),
          sendCommand('getDeviceUuid'),
          sendCommand('getDeviceSerial'),
          window.__ergonLegacyCordova ? sendCommand('getDeviceInfo') : Promise.resolve(null)
        ])
        .then(function(results) {
          var platform = results[0];
          var uuid = results[1];
          var serial = results[2];

          window.device.platform = platform.platform || platform;
          window.device.uuid = uuid.uuid || uuid;
          window.device.serial = serial.serial || serial;
          window.device.cordova = '12.0.0-postmessage-bridge';
          window.device.model = 'Unknown';
          window.device.version = 'unknown';
          window.device.manufacturer = 'Unknown';
          window.device.isVirtual = false;
          if (results[3]) Object.assign(window.device, results[3]);

          log('Device info caricato', 'success');

          dispatchDeviceReady();
        })
        .catch(function(error) {
          log('Errore caricamento device info: ' + error, 'error');
          if (window.__ergonLegacyCordova || window.__ergonDesktop) {
            window.dispatchEvent(new CustomEvent('ergonbridgeerror', { detail: error.message }));
            return;
          }
          window.device.platform = 'Android';
          window.device.uuid = 'unknown';
          window.device.serial = 'unknown';
          dispatchDeviceReady();
        });
      }
    });

    var bridgeReadyAttempts = 0;
    function sendBridgeReady() {
      if (platformReadyReceived) {
        return;
      }

      bridgeReadyAttempts++;
      window.postMessage({ type: 'BRIDGE_READY' }, '*');

      if (bridgeReadyAttempts >= 40 && bridgeReadyInterval) {
        clearInterval(bridgeReadyInterval);
        bridgeReadyInterval = null;
        log('PLATFORM_READY non ricevuto dopo vari tentativi', 'warn');
      }
    }

    sendBridgeReady();
    bridgeReadyInterval = setInterval(sendBridgeReady, 250);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }

  window.__bridge = {
    sendCommand: sendCommand,
    pendingRequests: pendingRequests,
    config: BRIDGE_CONFIG
  };

  log('Bridge postMessage caricato e pronto!', 'success');

})(window);
