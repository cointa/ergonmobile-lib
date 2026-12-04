/**
 * UNIVERSAL BRIDGE - postMessage Based
 * Version: 1.0.0
 * Encoding: UTF-8
 */

(function(window) {
  'use strict';

  // BEGIN GENERATED DIAGNOSTICS
  // Embedded privately in existing scripts: no new template dependency.
  // The host owns __ergonDevTools. Never create, persist or modify it.
  var ergonDiagnostics = (function() {
      function enabled(feature) {
          try {
              var state = window.__ergonDevTools;
              if (!state || typeof state !== "object" || Array.isArray(state) ||
                  state.version !== 1 ||
                  typeof state.debugAllowed !== "boolean" ||
                  typeof state.developerAllowed !== "boolean" ||
                  typeof state.debugEnabled !== "boolean" ||
                  typeof state.developerEnabled !== "boolean") return false;
              return state[feature + "Allowed"] === true && state[feature + "Enabled"] === true;
          } catch (_) {
              return false;
          }
      }

      return {
          debugEnabled: function() { return enabled("debug"); },
          developerEnabled: function() { return enabled("developer"); },
          // Only call with controlled, static messages, never native/server payloads.
          write: function(message, level) {
              if (level !== "error" && !enabled("debug")) return;
              try {
                  if (window.console && typeof window.console.log === "function") {
                      window.console.log(message);
                  }
              } catch (_) {
                  // Diagnostics must not interrupt normal functionality.
              }
          }
      };
  })();
  // END GENERATED DIAGNOSTICS

  var isIOS = /iPad|iPhone|iPod/.test(window.navigator.userAgent) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (isIOS) {
    function fixFastClickInputFocus() {
      if (!window.FastClick) return;

      var originalFocus = window.FastClick.prototype.focus;
      window.FastClick.prototype.focus = function(targetElement) {
        // FastClick's setSelectionRange alone does not focus WKWebView inputs on iOS.
        if (targetElement.tagName === 'INPUT' || targetElement.tagName === 'TEXTAREA') {
          targetElement.focus();
        }
        return originalFocus.call(this, targetElement);
      };
    }

    // The remote template loads this bridge before Onsen, unlike the local app.
    if (window.FastClick) {
      fixFastClickInputFocus();
    } else if (document.readyState === 'loading') {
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

  function generateRequestId() {
    return 'req_' + Date.now() + '_' + (++requestIdCounter);
  }

  function log(message, level) {

    var prefix = {
      'info': '[INFO]',
      'warn': '[WARN]',
      'error': '[ERROR]',
      'success': '[OK]'
    }[level || 'info'] || '[LOG]';

    ergonDiagnostics.write(prefix + ' [BRIDGE] ' + message, level);
  }

  function sendCommand(command, data, options) {
    data = data || {};
    options = options || {};
    return new Promise(function(resolve, reject) {
      var requestId = generateRequestId();
      log('Invio comando bridge');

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

    log('Ricevuta risposta bridge');

    var pending = pendingRequests.get(message.id);
    if (!pending) {
      log('Nessuna richiesta in attesa per la risposta', 'warn');
      return;
    }

    clearTimeout(pending.timeoutId);
    pendingRequests.delete(message.id);

    if (message.error) {
      log('Comando bridge fallito', 'error');
      pending.reject(new Error(message.error));
    } else {
      log('Comando bridge completato', 'success');
      pending.resolve(message.data);
    }
  });

  // Device API
  if (!window.device) window.device = {};

  // Cordova API
  window.cordova = window.cordova || {};
  window.cordova.file = { dataDirectory: 'cdvfile://localhost/persistent/' };
  window.cordova.plugin = window.cordova.plugin || {};

  // HTTP Plugin
  window.cordova.plugin.http = {
    _globalHeaders: {},
    setHeader: function(key, value) {
      log('HTTP Header impostato');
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
      log('InAppBrowser.open');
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
    }
  };

  // App Version
  window.getAppVersion = function() {
    return sendCommand('getAppVersion').then(function(result) {
      // Ritorna solo la stringa della versione, non l'oggetto
      return result.version || result;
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
          log('Errore pulizia cache', 'error');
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
        log('FileEntry.file');

        // Determina se il file è binario dall'estensione
        var ext = this.name.split('.').pop().toLowerCase();
        var isBinary = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'avi', 'mov', 'm4a', 'mp3', 'wav'].indexOf(ext) !== -1;
        var command = isBinary ? 'fileReadAsDataURL' : 'fileRead';

        sendCommand(command, { path: cleanPath })
          .then(function(result) {
            // Controlla se c'è un errore nel result
            if (result.error) {
              log('Errore lettura file', 'error');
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

            log('File object creato');
            successCallback && successCallback(file);
          }.bind(this))
          .catch(function(error) {
            log('Errore lettura file', 'error');
            errorCallback && errorCallback({ code: 1, message: error.message });
          });
      },

      createWriter: function(successCallback, errorCallback) {
        log('FileEntry.createWriter');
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
                    log('Errore scrittura', 'error');
                    writer.onerror && writer.onerror({ message: result.error });
                  } else {
                    log('File scritto', 'success');
                    writer.onwriteend && writer.onwriteend();
                  }
                })
                .catch(function(error) {
                  log('Errore scrittura', 'error');
                  writer.onerror && writer.onerror(error);
                });
            };
            reader.onerror = function(error) {
              log('Errore lettura blob', 'error');
              writer.onerror && writer.onerror(error);
            };
            reader.readAsText(blob);
          },

          seek: function(offset) {
            this.position = offset;
          },
          truncate: function(size) {
            log('FileWriter.truncate');
          },
          abort: function() {
            log('FileWriter.abort');
          }
        };

        successCallback && successCallback(writer);
      },

      remove: function(successCallback, errorCallback) {
        log('FileEntry.remove');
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
        log('DirectoryEntry.getFile');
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
        log('DirectoryEntry.getDirectory');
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
        log('DirectoryEntry.removeRecursively');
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

  window.resolveLocalFileSystemURL = function(url, successCallback, errorCallback) {
    log('resolveLocalFileSystemURL');
    var path = url
      .replace('cdvfile://localhost/persistent/', '')
      .replace('file://', '')
      .replace(/^data\/data\//, '')
      .replace(/^\/+/, '');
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
            log('File non trovato', 'error');
            errorCallback && errorCallback({ code: 1, message: 'File non trovato' });
          }
        })
        .catch(function(error) {
          log('Errore verifica file', 'error');
          errorCallback && errorCallback({ code: 1, message: error.message });
        });
    }
  };

  window.requestFileSystem = function(type, size, successCallback, errorCallback) {
    log('requestFileSystem');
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
        log('Camera.getPicture');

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
          log('Camera.getPicture success', 'success');
          successCallback && successCallback(result.filePath);
        })
        .catch(function(error) {
          log('Camera.getPicture error', 'error');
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
        log('Capture.captureVideo');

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
          log('Capture.captureVideo error', 'error');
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
          log('Capture.captureImage error', 'error');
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
          log('Capture.captureAudio error', 'error');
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
        log('AudioRecorder.recordAudio');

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
          log('AudioRecorder.recordAudio error', 'error');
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
    log('FileTransfer.upload');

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
      log('FileTransfer: Upload completato', 'success');

      var uploadResult = {
        bytesSent: result.bytesSent,
        responseCode: result.responseCode,
        response: result.response,
        headers: {} // Flutter non ritorna headers della response direttamente qui
      };

      if (result.responseCode >= 200 && result.responseCode < 300) {
        successCallback && successCallback(uploadResult);
      } else {
        log('FileTransfer: Upload fallito', 'error');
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
      log('FileTransfer: Errore upload', 'error');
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

  // Override di addEventListener per intercettare deviceready
  var originalAddEventListener = document.addEventListener;
  document.addEventListener = function(type, listener, options) {
    if (type === 'deviceready') {
      log('Listener deviceready registrato');
      
      if (deviceReadyFired) {
        // deviceready già dispatched, chiama il listener immediatamente
        setTimeout(function() {
          log('Chiamata immediata listener deviceready (già fired)');
          listener.call(document, new Event('deviceready'));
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
        log('Piattaforma pronta! Caricamento device info...', 'success');

        Promise.all([
          sendCommand('getDevicePlatform'),
          sendCommand('getDeviceUuid'),
          sendCommand('getDeviceSerial')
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

          log('Device info caricato', 'success');

          dispatchDeviceReady();
        })
        .catch(function(error) {
          log('Errore caricamento device info', 'error');
          window.device.platform = 'Android';
          window.device.uuid = 'unknown';
          window.device.serial = 'unknown';
          dispatchDeviceReady();
        });
      }
    });

    window.postMessage({ type: 'BRIDGE_READY' }, '*');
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
