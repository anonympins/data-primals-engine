import React, { Component } from 'react';
import { FaExclamationTriangle } from 'react-icons/fa';

class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error("Chart error caught by ErrorBoundary:", error, errorInfo);
        if (this.props.onError) {
            this.props.onError(error, errorInfo);
        }
    }

    resetError = () => {
        this.setState({ hasError: false, error: null });
    };

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return typeof this.props.fallback === 'function'
                    ? this.props.fallback(this.state.error, this.resetError)
                    : this.props.fallback;
            }

            return (
                <div className="chart-error" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#e74c3c', padding: '16px', textAlign: 'center' }}>
                    <FaExclamationTriangle size="2em" />
                    <p style={{ margin: '8px 0', fontWeight: 'bold' }}>
                        {this.props.title || "Erreur lors de l'affichage du graphique"}
                    </p>
                    <p style={{ fontSize: '0.85em', margin: '4px 0', opacity: 0.85, wordBreak: 'break-word', maxWidth: '90%' }}>
                        {this.state.error?.message}
                    </p>
                    {this.props.onReset && (
                        <button
                            type="button"
                            onClick={() => { this.resetError(); this.props.onReset(); }}
                            style={{ marginTop: '10px', padding: '4px 12px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#fff' }}
                        >
                            {this.props.resetLabel || "Réinitialiser"}
                        </button>
                    )}
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;