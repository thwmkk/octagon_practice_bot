require('dotenv').config();
const express = require('express');
const { sequelize } = require('./models');
const BotService = require('./services/botService');

const app = express();
const PORT = process.env.PORT || 3000;

async function initializeApp() {
  try {
    await sequelize.authenticate();
    console.log('✅ DB connection established');
    
    // Инициализация бота и сервера
    const botService = new BotService(process.env.TELEGRAM_BOT_TOKEN);
    console.log('🤖 Bot initialized');
    
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('❌ Startup error:', error);
    process.exit(1);
  }
}

initializeApp();