module.exports = function(grunt) {

  // Project configuration.
  grunt.initConfig({
    pkg: grunt.file.readJSON('package.json'),
    uglify: {
      options: {
        banner: '/*! <%= pkg.name %> <%= grunt.template.today("yyyy-mm-dd") %> */\n'
      },
      build: {
        src: 'js/<%= pkg.name %>.concat.js',
        dest: 'js/<%= pkg.name %>.min.js'
      }
    },
    cssmin: {
      build: {
        src: 'css/<%= pkg.name %>.concat.css',
        dest: 'css/<%= pkg.name %>.min.css'
      }
    },
    concat: {
      css: {
        src: [
          'css/main.css',
          'css/color.css'
        ],
        dest: 'css/<%= pkg.name %>.concat.css'
      },
      js: {
        options: {
          process: function(src, filepath) {
            return '// Source: ' + filepath + '\n' + src;
          }
        },
        src: [
          'js/changelog.js',
          'js/pitch.js',
          'js/notice.js',
          'js/pttchrome.js', 
          'js/touch_controller.js',
          'js/drive_sync.js',
          'js/updater.js',
          'js/app_conn.js', 
          'js/geoip.js',
          'js/push_insights.js',
          'js/spam_guard.js',
          'js/hosting_ip.js',
          'js/fact_check.js',
          'js/reader.js',
          'js/frame_style.js',
          'js/mobile_ptt.js',
          'js/mobile.js',
          'js/mobile_home.js',
          'js/mobile_board.js',
          'js/mobile_article.js',
          'js/mobile_live.js',
          'js/mobile_settings.js',
          'js/predefined_config.js', 
          'js/pref.js', 
          'js/emoticon.js',
          'js/symbols.js',
          'js/input_helper.js',
          'js/fast_modpow.js',
          'js/ssh.js', 
          'js/telnet.js', 
          'js/b2u_table.js',
          'js/u2b_table.js',
          'js/term_buf.js', 
          'js/term_view.js', 
          'js/ansi_parser.js',
          'js/symbol_table.js', 
          'js/string_util.js',
          'js/i18n.js',
          'js/en_US_messages.js',
          'js/zh_TW_messages.js',
          'js/main.js',
        ],
        dest: 'js/<%= pkg.name %>.concat.js',
      },
    },
    jshint: {
      files: [
          'js/changelog.js',
          'js/notice.js',
          'js/pttchrome.js', 
          'js/touch_controller.js',
          'js/drive_sync.js',
          'js/app_conn.js', 
          'js/geoip.js',
          'js/push_insights.js',
          'js/spam_guard.js',
          'js/reader.js',
          'js/frame_style.js',
          'js/mobile_ptt.js',
          'js/mobile.js',
          'js/mobile_home.js',
          'js/mobile_board.js',
          'js/mobile_article.js',
          'js/mobile_live.js',
          'js/mobile_settings.js',
          'js/predefined_config.js', 
          'js/pref.js', 
          'js/emoticon.js',
          'js/symbols.js',
          'js/input_helper.js',
          'js/fast_modpow.js',
          'js/ssh.js', 
          'js/telnet.js', 
          'js/b2u_table.js',
          'js/u2b_table.js',
          'js/term_buf.js', 
          'js/term_view.js', 
          'js/ansi_parser.js',
          'js/symbol_table.js', 
          'js/string_util.js',
          'js/i18n.js',
          'js/en_US_messages.js',
          'js/zh_TW_messages.js',
          'js/main.js',
        ],
      options: {
        // options here to override JSHint defaults
        shadow: true,
        esnext: true,
        globals: {
          jQuery: true,
          console: true,
          module: true,
          document: true
        }
      }
    }
  });

  // Load the plugin that provides the "uglify" task.
  grunt.loadNpmTasks('grunt-contrib-uglify');
  grunt.loadNpmTasks('grunt-contrib-concat');
  grunt.loadNpmTasks('grunt-contrib-jshint');
  grunt.loadNpmTasks('grunt-contrib-cssmin');

  // Default task(s).
  grunt.registerTask('default', ['jshint', 'concat:css', 'cssmin', 'concat:js', 'uglify']);

};
