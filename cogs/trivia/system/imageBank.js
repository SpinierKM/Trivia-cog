const fs = require('fs');
const path = require('path');

class ImageBank {
  constructor() {
    // Try multiple possible paths for the questions file
    this.possiblePaths = [
      path.join(__dirname, 'data/animalQuestions.json'),
      path.join(__dirname, 'animalQuestions.json'),
      path.join(process.cwd(), 'data/animalQuestions.json'),
      path.join(process.cwd(), 'animalQuestions.json')
    ];
    this.questionsPath = null;
    this.questions = [];        // Array of questions, for existing logic
    this.questionMap = {};      // Object keyed by question name, for fast lookup
    this.usedQuestions = new Set();
    this.loadQuestions();
  }

  findQuestionsFile() {
    for (const possiblePath of this.possiblePaths) {
      if (fs.existsSync(possiblePath)) {
        console.log(`✅ Found questions file at: ${possiblePath}`);
        return possiblePath;
      }
    }
    console.error('❌ Could not find animalQuestions.json in any of these locations:', this.possiblePaths);
    return null;
  }

  loadQuestions() {
    try {
      this.questionsPath = this.findQuestionsFile();
      if (!this.questionsPath) {
        console.error('❌ No questions file found, ImageBank will be empty');
        return [];
      }

      const rawData = fs.readFileSync(this.questionsPath, 'utf8');
      const data = JSON.parse(rawData);

      if (Array.isArray(data.questions)) {
        // Old format: array
        this.questions = data.questions;
        this.questionMap = {};
        for (const q of this.questions) {
          this.questionMap[q.answer] = q;
        }
      } else if (typeof data.questions === 'object' && data.questions !== null) {
        // New format: object keyed by question names
        this.questionMap = data.questions;
        this.questions = Object.values(this.questionMap);
      } else {
        // Unknown format, fallback empty
        console.warn('⚠️ Unknown questions format in file, using empty array');
        this.questions = [];
        this.questionMap = {};
      }

      console.log(`✅ Loaded ${this.questions.length} questions from ${this.questionsPath}`);
      return this.questions;
    } catch (error) {
      console.error('❌ Error loading animal questions:', error);
      this.questions = [];
      this.questionMap = {};
    }
    return [];
  }

  getRandomQuestion() {
    if (this.questions.length === 0) {
      console.error('❌ No questions available in ImageBank');
      return null;
    }

    const availableQuestions = this.questions.filter(q => !this.usedQuestions.has(q.id));

    if (availableQuestions.length === 0) {
      console.log('🔄 All questions used, resetting used questions set');
      this.usedQuestions.clear();
      return this.getRandomQuestion();
    }

    const randomIndex = Math.floor(Math.random() * availableQuestions.length);
    const selectedQuestion = availableQuestions[randomIndex];
    this.usedQuestions.add(selectedQuestion.id);

    return {
      id: selectedQuestion.id,
      imagePath: selectedQuestion.imagePath,
      imagePathSolved: selectedQuestion.imagePathSolved, // Ensure this is included
      answer: selectedQuestion.answer,
      alternativeAnswers: selectedQuestion.alternativeAnswers || [],
      difficulty: selectedQuestion.difficulty || 'medium',
      category: selectedQuestion.category || 'unknown',
      timestamp: Date.now()
    };
  }

  getQuestionById(id) {
    return this.questions.find(q => q.id === id);
  }

  getQuestionByName(name) {
    return this.questionMap[name];
  }

  getQuestionsByDifficulty(difficulty) {
    return this.questions.filter(q => q.difficulty === difficulty);
  }

  getQuestionsByCategory(category) {
    return this.questions.filter(q => q.category === category);
  }

  addQuestion(questionData) {
    const newId = (this.questions.length + 1).toString().padStart(3, '0');
    const newQuestion = {
      id: newId,
      ...questionData
    };
    this.questions.push(newQuestion);
    this.questionMap[newQuestion.answer] = newQuestion;
    this.saveQuestions();
    return newQuestion;
  }

  saveQuestions() {
    try {
      if (!this.questionsPath) {
        console.error('❌ Cannot save questions: no valid path');
        return;
      }
      const data = { questions: this.questionMap };
      fs.writeFileSync(this.questionsPath, JSON.stringify(data, null, 2));
      console.log(`✅ Questions saved to ${this.questionsPath}`);
    } catch (error) {
      console.error('❌ Error saving questions:', error);
    }
  }

  getTotalQuestions() {
    return this.questions.length;
  }

  getStats() {
    const stats = {
      total: this.questions.length,
      used: this.usedQuestions.size,
      remaining: this.questions.length - this.usedQuestions.size,
      byDifficulty: {},
      byCategory: {},
      questionsPath: this.questionsPath
    };

    this.questions.forEach(q => {
      const difficulty = q.difficulty || 'unknown';
      stats.byDifficulty[difficulty] = (stats.byDifficulty[difficulty] || 0) + 1;
      const category = q.category || 'unknown';
      stats.byCategory[category] = (stats.byCategory[category] || 0) + 1;
    });

    return stats;
  }

  resetUsedQuestions() {
    this.usedQuestions.clear();
    console.log('🔄 Used questions reset');
  }

  imageExists(imagePath) {
    try {
      const fullPath = path.resolve(imagePath);
      return fs.existsSync(fullPath);
    } catch (error) {
      return false;
    }
  }

  validateQuestion(question) {
    const errors = [];

    if (!question.answer || question.answer.trim() === '') {
      errors.push('Answer is required');
    }

    if (!question.imagePath || question.imagePath.trim() === '') {
      errors.push('Image path is required');
    } else if (!this.imageExists(question.imagePath)) {
      errors.push('Image file does not exist');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }
}

module.exports = ImageBank;
