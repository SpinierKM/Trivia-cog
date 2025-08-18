class QuestionTypes {
    static ANIMAL_SILHOUETTE = 'animal_silhouette';
    static ANIMAL_CLOSEUP = 'animal_closeup';
    static ANIMAL_HABITAT = 'animal_habitat';
    static ANIMAL_SOUND = 'animal_sound';

    static getTypeConfig(type) {
        const configs = {
            [this.ANIMAL_SILHOUETTE]: {
                name: 'Animal Silhouette',
                description: 'Guess the animal from its silhouette',
                difficulty: 'medium',
                timeout: 60000, // 60 seconds
                pointsBase: 10
            },
            [this.ANIMAL_CLOSEUP]: {
                name: 'Animal Close-up',
                description: 'Guess the animal from a close-up image',
                difficulty: 'easy',
                timeout: 45000, // 45 seconds
                pointsBase: 5
            },
            [this.ANIMAL_HABITAT]: {
                name: 'Animal Habitat',
                description: 'Guess the animal from its natural habitat',
                difficulty: 'hard',
                timeout: 90000, // 90 seconds
                pointsBase: 15
            },
            [this.ANIMAL_SOUND]: {
                name: 'Animal Sound',
                description: 'Guess the animal from its sound',
                difficulty: 'hard',
                timeout: 30000, // 30 seconds
                pointsBase: 20
            }
        };

        return configs[type] || configs[this.ANIMAL_SILHOUETTE];
    }

    static getAllTypes() {
        return [
            this.ANIMAL_SILHOUETTE,
            this.ANIMAL_CLOSEUP,
            this.ANIMAL_HABITAT,
            this.ANIMAL_SOUND
        ];
    }

    static getRandomType() {
        const types = this.getAllTypes();
        return types[Math.floor(Math.random() * types.length)];
    }

    static getDifficultyMultiplier(difficulty) {
        const multipliers = {
            'easy': 1.0,
            'medium': 1.2,
            'hard': 1.5,
            'expert': 2.0
        };
        return multipliers[difficulty] || 1.0;
    }

    static calculatePoints(basePoints, difficulty, timeRemaining, totalTime) {
        const difficultyMultiplier = this.getDifficultyMultiplier(difficulty);
        const timeBonus = Math.floor((timeRemaining / totalTime) * basePoints * 0.5);
        return Math.floor(basePoints * difficultyMultiplier) + timeBonus;
    }
}

module.exports = QuestionTypes;
