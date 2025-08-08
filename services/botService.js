const TelegramBot = require('node-telegram-bot-api');
const { User, Group, Subject, Task, sequelize } = require('../models');
const AdminService = require('./AdminService');
const CuratorService = require('./CuratorService');
const StudentService = require('./StudentService');
const { Op } = require('sequelize');

class BotService {
  constructor(token) {
    this.bot = new TelegramBot(token, { polling: true });
    this.userStates = {};

    this.adminService = new AdminService(this.bot, this.userStates);
    this.curatorService = new CuratorService(this.bot, this.userStates);
    this.studentService = new StudentService(this.bot, this.userStates);

    this.setupHandlers();
  }

  setupHandlers() {
    this.bot.onText(/\/start/, async (msg) => {
      const chatId = msg.chat.id;
      delete this.userStates[chatId];
      await this.showRoleSelection(chatId);
    });

    this.bot.on('message', async (msg) => {
      const chatId = msg.chat.id;
      const text = msg.text;
      if (!text) return;

      const state = this.userStates[chatId];
      if (!state) return;

      if (state.state === 'awaiting_task_type') {
        await this.studentService.processTaskType(chatId, text);
        return;
      }

      if (state.state && state.state.startsWith('awaiting_task_')) {
        await this.studentService.processTaskDetails(chatId, text);
        return;
      }

      if (state.state === 'awaiting_subject_name') {
        await this.studentService.processSubjectName(chatId, text);
        return;
      }

      if (state.state === 'awaiting_group_name') {
        await this.studentService.processGroupName(chatId, text);
        return;
      }

      if (typeof state === 'string') {
        const state = this.userStates[chatId];
if (state?.startsWith('assign_curator_')) {
  // Обработка будет автоматически выполнена в handleForwardedMessage
  await this.bot.sendMessage(chatId, 'Пожалуйста, перешлите сообщение от пользователя');
}
        if (state.startsWith('edit_group_')) {
          const groupId = state.split('_')[2];
          await this.adminService.editGroupName(chatId, groupId, text);
          return;
        }
      }
      if (state.state === 'curator_awaiting_subject_name') {
  await this.curatorService.processSubjectCreation(chatId, text);
  return;
}

if (state.state === 'curator_awaiting_task_title') {
  await this.curatorService.processTaskCreation(chatId, text);
  return;
}

    });

    this.bot.on('callback_query', async (query) => {
      const chatId = query.message.chat.id;
      const data = query.data;

      await this.bot.answerCallbackQuery(query.id);

      try {
        const [user] = await User.findOrCreate({
          where: { telegramId: chatId.toString() },
          defaults: {
            firstName: query.from.first_name || 'User',
            lastName: query.from.last_name || '',
            username: query.from.username || null,
            role: 'student'
          }
        });

        if (data.startsWith('complete_')) {
          const parts = data.split('_');
          const taskId = parts[1];
          const groupId = parts[2];
          await this.studentService.completeTask(chatId, taskId, groupId);
          return;
        }

        if (data.startsWith('role_')) {
          const role = data.split('_')[1];
          await this.handleRoleSelection(chatId, role);
          return;
        }

        if (data === 'main_menu') {
          await this.showMainMenu(chatId, user.role);
          return;
        }

        if (user.role === 'student') {
          await this.studentService.handleCallback(chatId, data, query.id);
        } else if (user.role === 'admin') {
          await this.adminService.handleCallback(chatId, data, query.id);
        } else if (user.role === 'curator') {
          await this.curatorService.handleCallback(chatId, data, query.id);
        } else {
          await this.bot.sendMessage(chatId, 'Неизвестная роль пользователя.');
        }
      } catch (error) {
        console.error('Error in callback handler:', error);
        await this.bot.sendMessage(chatId, 'Произошла ошибка. Попробуйте позже.');
      }
    });
  }

  async showRoleSelection(chatId) {
    await this.bot.sendMessage(chatId, 'Выберите вашу роль:', {
      reply_markup: {
        inline_keyboard: [
          [{ text: '👨‍🎓 Студент', callback_data: 'role_student' }],
          [{ text: '👨‍🏫 Куратор', callback_data: 'role_curator' }],
          [{ text: '👨‍💼 Администратор', callback_data: 'role_admin' }]
        ]
      }
    });
  }

  async handleRoleSelection(chatId, role) {
    const [user, created] = await User.findOrCreate({
      where: { telegramId: chatId.toString() },
      defaults: { telegramId: chatId.toString(), role }
    });

    if (!created && user.role !== role) {
      await user.update({ role });
    }

    await this.showMainMenu(chatId, role);
  }

  async showMainMenu(chatId, role) {
    if (role === 'student') {
      await this.studentService.showMainMenu(chatId);
    } else if (role === 'curator') {
      await this.curatorService.showMainMenu(chatId);
    } else if (role === 'admin') {
      await this.adminService.showMainMenu(chatId);
    } else {
      await this.bot.sendMessage(chatId, 'Неизвестная роль.');
    }
  }
}

module.exports = BotService;