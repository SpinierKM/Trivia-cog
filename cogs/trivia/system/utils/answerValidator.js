class AnswerValidator {
    static normalize(answer) {
        return answer.toLowerCase()
            .trim()
            .replace(/[^\w\s]/gi, '') // Remove special characters
            .replace(/\s+/g, ' '); // Normalize whitespace
    }

    static validateAnswer(userAnswer, correctAnswer, alternativeAnswers = []) {
        const normalizedUserAnswer = this.normalize(userAnswer);
        const normalizedCorrectAnswer = this.normalize(correctAnswer);
        
        // Check exact match
        if (normalizedUserAnswer === normalizedCorrectAnswer) {
            return { isCorrect: true, matchType: 'exact' };
        }

        // Check alternative answers
        for (const altAnswer of alternativeAnswers) {
            const normalizedAltAnswer = this.normalize(altAnswer);
            if (normalizedUserAnswer === normalizedAltAnswer) {
                return { isCorrect: true, matchType: 'alternative' };
            }
        }

        // Check if answer contains the correct answer
        if (normalizedUserAnswer.includes(normalizedCorrectAnswer) && 
            normalizedCorrectAnswer.length >= 4) {
            return { isCorrect: true, matchType: 'contains' };
        }

        return { isCorrect: false, matchType: 'none' };
    }

    static levenshteinDistance(str1, str2) {
        const matrix = [];

        for (let i = 0; i <= str2.length; i++) {
            matrix[i] = [i];
        }

        for (let j = 0; j <= str1.length; j++) {
            matrix[0][j] = j;
        }

        for (let i = 1; i <= str2.length; i++) {
            for (let j = 1; j <= str1.length; j++) {
                if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
                    matrix[i][j] = matrix[i - 1][j - 1];
                } else {
                    matrix[i][j] = Math.min(
                        matrix[i - 1][j - 1] + 1, // substitution
                        matrix[i][j - 1] + 1,     // insertion
                        matrix[i - 1][j] + 1      // deletion
                    );
                }
            }
        }

        return matrix[str2.length][str1.length];
    }

    static getSimilarityScore(answer1, answer2) {
        const distance = this.levenshteinDistance(
            this.normalize(answer1), 
            this.normalize(answer2)
        );
        const maxLength = Math.max(answer1.length, answer2.length);
        return 1 - (distance / maxLength);
    }

    static getHint(correctAnswer) {
        const normalized = this.normalize(correctAnswer);
        if (normalized.length <= 3) {
            return `${normalized[0]}${'*'.repeat(normalized.length - 1)}`;
        }
        
        const visibleChars = Math.ceil(normalized.length * 0.3);
        const hint = normalized.substring(0, visibleChars) + 
                    '*'.repeat(normalized.length - visibleChars);
        return hint;
    }
}

module.exports = AnswerValidator;
