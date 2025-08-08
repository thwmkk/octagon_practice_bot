const schedule = require('node-schedule');
const { Task, User } = require('../models');
const moment = require('moment');

class NotificationService {
  constructor(bot) {
    this.bot = bot;
    this.setupNotifications();
  }

  setupNotifications() {
    // Daily check for upcoming deadlines
    schedule.scheduleJob('0 9 * * *', async () => {
      const now = new Date();
      const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const threeDaysLater = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
      
      // Find tasks with deadlines in the next week
      const upcomingTasks = await Task.findAll({
        where: {
          deadline: {
            [Op.between]: [now, weekLater]
          },
          status: {
            [Op.not]: 'completed'
          }
        },
        include: [User, Group]
      });
      
      for (const task of upcomingTasks) {
        const daysLeft = moment(task.deadline).diff(moment(), 'days');
        
        // Check user notification settings
        const user = await User.findByPk(task.userId);
        if (!user.notificationSettings) continue;
        
        // Week notification
        if (daysLeft <= 7 && daysLeft > 3 && user.notificationSettings.weekBefore) {
          this.bot.sendMessage(
            user.telegramId,
            `Напоминание: до дедлайна задачи "${task.title}" осталась неделя (${moment(task.deadline).format('DD.MM.YYYY')})`
          );
        }
        
        // 3 days notification
        if (daysLeft <= 3 && user.notificationSettings.threeDaysBefore) {
          this.bot.sendMessage(
            user.telegramId,
            `Срочно: до дедлайна задачи "${task.title}" осталось ${daysLeft} дня (${moment(task.deadline).format('DD.MM.YYYY')})`
          );
        }
      }
    });
  }
}

module.exports = NotificationService;